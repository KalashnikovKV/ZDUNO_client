# syntax=docker/dockerfile:1.29@sha256:572cebbc2b15e6f84c077742952674889cb63cd5e9b80abdffcbe587b6f19183

# Base images (and the Dockerfile syntax above) are pinned to the digest of their multi-arch index
# (amd64 and arm64), so every build gets the same bytes; the tag is only for people. To update,
# print the digest and the version:
#   docker buildx imagetools inspect node:24-alpine --format '{{.Manifest.Digest}} {{(index .Image "linux/amd64").Config.Env}}'
#   docker buildx imagetools inspect nginxinc/nginx-unprivileged:stable-alpine --format '{{.Manifest.Digest}} {{(index .Image "linux/amd64").Config.Env}}'
#   docker buildx imagetools inspect docker/dockerfile:1 --format '{{.Manifest.Digest}}'
# and write tag and digest here as name:<version>-alpine…@sha256:<digest>. The other front-end
# uses both images and the API (../ZDUNO_server_admin) the node one: move them together.
FROM node:24.24.0-alpine3.25@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build && find dist -name '*.map' -delete \
 && find dist -type f \( -name '*.js' -o -name '*.css' -o -name '*.svg' -o -name '*.html' -o -name '*.json' -o -name '*.webmanifest' \) -exec gzip -k -9 {} +

FROM nginxinc/nginx-unprivileged:1.30.6-alpine@sha256:f5116ed4606f3eb015dd4a8e28cb9b351476dc0ad4bc6e9f93b19cec130cdf03
COPY nginx/default.conf /etc/nginx/conf.d/default.conf
COPY nginx/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
