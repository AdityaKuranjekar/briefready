# AWS path: NOT DEPLOYED. Build from the repository root:
#   docker build -f infra/aws/Dockerfile -t briefready-aws .
# The image is a Lambda container. To try it as a plain server:
#   docker run --rm -p 8080:8080 -e COUNTER=memory -e PUBLIC_ORIGIN=http://localhost:8080 --entrypoint node briefready-aws infra/aws/server.mjs
FROM public.ecr.aws/docker/library/node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM public.ecr.aws/lambda/nodejs:22
WORKDIR ${LAMBDA_TASK_ROOT}
# No runtime packages: the server imports only our source.
COPY --from=build /app/package.json ./
COPY --from=build /app/dist ./dist
COPY --from=build /app/src ./src
COPY --from=build /app/infra/aws/server.mjs ./infra/aws/
ENV NODE_ENV=production
CMD ["infra/aws/server.handler"]
