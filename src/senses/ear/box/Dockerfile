# The Ear's box: the guidepup image plus Firefox for Playwright. The
# repository's src is mounted read-only at /box/src when the box runs, so no
# source code is copied into the image.
FROM ghcr.io/guidepup/guidepup:0.41.0-ubuntu-resolute-node24
WORKDIR /box
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
ENV PLAYWRIGHT_BROWSERS_PATH=/box/browsers
RUN npx playwright install firefox
# The box opens pages from the web, so nothing in it runs as root. The image
# keeps the screen reader's own files in root's home: the user gets a copy.
RUN mkdir -p /home/ubuntu/.cache \
  && cp -r /root/.cache/guidepup /home/ubuntu/.cache/guidepup \
  && chown -R ubuntu:ubuntu /home/ubuntu
ENV HOME=/home/ubuntu
USER ubuntu
