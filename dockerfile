# Use a Python image with PyTorch compatibility
FROM python:3.10-slim

# Install system dependencies for OpenCV and ML processing
RUN apt-get update && apt-get install -y \
    libgl1-mesa-glx \
    libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install Python dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy the backend and ML code
COPY ./backend /app/backend
COPY ./ml /app/ml

# Create storage directories
RUN mkdir -p /app/storage/uploads /app/storage/heatmaps

# Expose API port
EXPOSE 8000

# Default command (FastAPI). Celery worker will override this.
CMD ["uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "8000"]
FROM node:18-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:18-alpine AS runner
WORKDIR /app
ENV NODE_ENV production

COPY --from=builder /app/public ./public
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./package.json

EXPOSE 3000
CMD ["npm", "start"]