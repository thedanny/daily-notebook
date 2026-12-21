FROM node:24-bookworm
WORKDIR /app
COPY --chown=node:node package.json server.mjs store.mjs mcp.mjs openapi.mjs build.mjs icons.mjs notebook.wat ./
COPY --chown=node:node public ./public
RUN mkdir /data && chown node:node /data
USER node
RUN node build.mjs
ENV HOST=0.0.0.0 PORT=8080 DATA_DIR=/data
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=4s --start-period=3s --retries=3 CMD node -e "fetch('http://127.0.0.1:8080/health').then(r=>process.exit(r.ok?0:1))"
CMD ["node", "server.mjs"]
