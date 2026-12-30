# AWS path: NOT DEPLOYED. No `terraform apply` has ever been run. Cost: unknown.
# CloudFront -> Lambda function URL (container) -> DynamoDB counters. SES identity for loop emails.
terraform {
  required_version = ">= 1.6"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.0"
    }
  }
}

provider "aws" {
  region = var.region
}

variable "region" {
  type    = string
  default = "ap-south-1"
}

variable "image_uri" {
  type        = string
  description = "The image from infra/aws/Dockerfile, already pushed to ECR."
}

variable "public_origin" {
  type        = string
  default     = ""
  description = "https://<CloudFront domain>. Empty on the first apply; set it from the output and apply again."
}

# Sensitive, but Terraform still writes it to its state. Keep the state private.
variable "gemini_api_key" {
  type      = string
  default   = ""
  sensitive = true
}

variable "sender_email" {
  type        = string
  default     = ""
  description = "Address to verify in SES. Empty creates no identity."
}

# Proves a request came through CloudFront, so the viewer address can be trusted.
resource "random_password" "origin" {
  length  = 32
  special = false
}

resource "aws_dynamodb_table" "counters" {
  name         = "briefready-counters"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "k"

  attribute {
    name = "k"
    type = "S"
  }

  ttl {
    attribute_name = "expires"
    enabled        = true
  }
}

resource "aws_iam_role" "app" {
  name = "briefready-app"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Action    = "sts:AssumeRole"
      Principal = { Service = "lambda.amazonaws.com" }
    }]
  })
}

resource "aws_iam_role_policy_attachment" "logs" {
  role       = aws_iam_role.app.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

resource "aws_iam_role_policy" "counters" {
  name = "counters"
  role = aws_iam_role.app.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = ["dynamodb:GetItem", "dynamodb:UpdateItem"]
      Resource = aws_dynamodb_table.counters.arn
    }]
  })
}

resource "aws_cloudwatch_log_group" "app" {
  name              = "/aws/lambda/briefready"
  retention_in_days = 14
}

resource "aws_lambda_function" "app" {
  function_name = "briefready"
  role          = aws_iam_role.app.arn
  package_type  = "Image"
  image_uri     = var.image_uri
  memory_size   = 512
  timeout       = 25
  # A hard ceiling on how many copies run, and so on spend under a flood.
  reserved_concurrent_executions = 20

  environment {
    variables = {
      COUNTER_TABLE  = aws_dynamodb_table.counters.name
      ORIGIN_SECRET  = random_password.origin.result
      PUBLIC_ORIGIN  = var.public_origin
      GEMINI_API_KEY = var.gemini_api_key
    }
  }

  depends_on = [aws_cloudwatch_log_group.app]
}

resource "aws_lambda_function_url" "app" {
  function_name      = aws_lambda_function.app.function_name
  authorization_type = "NONE" # The server refuses requests without the origin secret.
}

resource "aws_lambda_permission" "url" {
  statement_id           = "public-url"
  action                 = "lambda:InvokeFunctionUrl"
  function_name          = aws_lambda_function.app.function_name
  principal              = "*"
  function_url_auth_type = "NONE"
}

resource "aws_lambda_permission" "url_invoke" {
  statement_id             = "public-url-invoke"
  action                   = "lambda:InvokeFunction"
  function_name            = aws_lambda_function.app.function_name
  principal                = "*"
  invoked_via_function_url = true
}

data "aws_cloudfront_cache_policy" "disabled" {
  name = "Managed-CachingDisabled"
}

data "aws_cloudfront_cache_policy" "optimized" {
  name = "Managed-CachingOptimized"
}

resource "aws_cloudfront_origin_request_policy" "app" {
  name = "briefready-viewer"

  cookies_config {
    cookie_behavior = "none"
  }
  query_strings_config {
    query_string_behavior = "all"
  }
  headers_config {
    header_behavior = "whitelist"
    headers {
      items = ["Origin", "Content-Type", "Sec-Fetch-Site", "CloudFront-Viewer-Address", "X-Owner-Key", "X-Client-Key"]
    }
  }
}

resource "aws_cloudfront_distribution" "app" {
  enabled         = true
  is_ipv6_enabled = true
  comment         = "BriefReady"

  origin {
    origin_id   = "app"
    domain_name = trimsuffix(trimprefix(aws_lambda_function_url.app.function_url, "https://"), "/")

    custom_origin_config {
      http_port              = 80
      https_port             = 443
      origin_protocol_policy = "https-only"
      origin_ssl_protocols   = ["TLSv1.2"]
    }

    custom_header {
      name  = "x-origin-secret"
      value = random_password.origin.result
    }
  }

  default_cache_behavior {
    target_origin_id         = "app"
    viewer_protocol_policy   = "redirect-to-https"
    allowed_methods          = ["GET", "HEAD", "OPTIONS", "PUT", "POST", "PATCH", "DELETE"]
    cached_methods           = ["GET", "HEAD"]
    cache_policy_id          = data.aws_cloudfront_cache_policy.disabled.id
    origin_request_policy_id = aws_cloudfront_origin_request_policy.app.id
    compress                 = true
  }

  # File names carry a hash, so they can be kept.
  ordered_cache_behavior {
    path_pattern             = "/assets/*"
    target_origin_id         = "app"
    viewer_protocol_policy   = "redirect-to-https"
    allowed_methods          = ["GET", "HEAD"]
    cached_methods           = ["GET", "HEAD"]
    cache_policy_id          = data.aws_cloudfront_cache_policy.optimized.id
    origin_request_policy_id = aws_cloudfront_origin_request_policy.app.id
    compress                 = true
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  viewer_certificate {
    cloudfront_default_certificate = true
  }
}

# A new SES account is in the sandbox and can only send to verified addresses.
resource "aws_sesv2_email_identity" "sender" {
  count          = var.sender_email == "" ? 0 : 1
  email_identity = var.sender_email
}

output "url" {
  value = "https://${aws_cloudfront_distribution.app.domain_name}"
}
