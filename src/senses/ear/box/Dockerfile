# The Ear's box: the guidepup image plus Firefox for Playwright. The
# repository's src is mounted read-only at /box/src when the box runs, so no
# source code is copied into the image.
FROM ghcr.io/guidepup/guidepup:0.41.0-ubuntu-resolute-node24
WORKDIR /box
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
ENV PLAYWRIGHT_BROWSERS_PATH=/box/browsers
RUN npx playwright install firefox
