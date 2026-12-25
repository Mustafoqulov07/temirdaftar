FROM node:22-alpine AS builder

WORKDIR /app

# Install pnpm
RUN corepack enable && corepack prepare pnpm@latest --activate

# Copy package files
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY .npmrc ./

# Install dependencies (including dev dependencies for build)
RUN pnpm install --frozen-lockfile

# Copy source code
COPY . .

# Generate Prisma client and keep a copy outside node_modules
RUN npx prisma generate && \
    node -e "const path=require('path');const p=require.resolve('@prisma/client/package.json');console.log(path.join(path.dirname(p),'..','..','.prisma'))" > /tmp/prisma-client-path && \
    rm -rf /prisma-client && cp -r "$(cat /tmp/prisma-client-path)" /prisma-client

# Build the application
RUN pnpm build

# Production stage
FROM node:22-alpine AS production

WORKDIR /app

ENV NODE_ENV=production

# Install pnpm
RUN corepack enable && corepack prepare pnpm@latest --activate

# Install production dependencies only
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY .npmrc ./

RUN pnpm install --frozen-lockfile --prod

# Copy generated Prisma client into the @prisma/client package location
COPY --from=builder /prisma-client ./.prisma-generated
RUN node -e "const fs=require('fs');const path=require('path');const p=require.resolve('@prisma/client/package.json');const dest=path.join(path.dirname(p),'..','..','.prisma');fs.rmSync(dest,{recursive:true,force:true});fs.cpSync('/app/.prisma-generated',dest,{recursive:true});fs.rmSync('/app/.prisma-generated',{recursive:true,force:true});"

# Copy built application and prisma files
COPY --from=builder /app/dist ./dist
COPY prisma ./prisma
COPY --from=builder /app/prisma.config.js ./prisma.config.js

# Expose port
EXPOSE 3000

# Start the application only. Database changes are NOT applied on startup.
CMD ["node", "dist/main"]
