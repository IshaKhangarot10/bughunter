# Official Playwright image: Chromium + all its system libraries preinstalled.
# The tag MUST match the "playwright" version in package.json (1.65.2), or the browser won't be found.
FROM mcr.microsoft.com/playwright:v1.65.2-noble

ENV NODE_ENV=production
WORKDIR /app

# Install dependencies first (cached layer). --ignore-scripts skips our postinstall
# ("playwright install chromium"): the browser is already in the image.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

COPY src ./src
COPY test-apps ./test-apps

# Run as the image's non-root user.
USER pwuser

# Render provides PORT (10000 by default); config.js reads it.
EXPOSE 10000
CMD ["node", "src/server.js"]
