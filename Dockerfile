FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY mvp/*.mjs mvp/*.css mvp/index.html mvp/*-template.csv mvp/advanced-examples.csv ./mvp/
COPY src/engine.mjs src/questions.mjs ./src/
COPY public/styles.css ./public/styles.css
COPY audit/preflight.mjs ./audit/preflight.mjs
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3100
USER node
EXPOSE 3100
HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=3 CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["sh","-c","export PUBLIC_ORIGIN=\"${PUBLIC_ORIGIN:-$RENDER_EXTERNAL_URL}\" && node audit/preflight.mjs && if [ \"$SEED_BETA\" = true ]; then node mvp/seed-beta.mjs || exit 1; fi && exec node mvp/server.mjs"]
