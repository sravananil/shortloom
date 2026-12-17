# ShortLoom Deployment Guide

## Overview

This document outlines the deployment strategy for ShortLoom, an AI-powered video shorts generator. The application consists of a Flask backend and a React frontend.

## Backend Deployment

### Prerequisites

- Python 3.8+ installed
- pip package manager
- Git

### Steps for Backend Deployment

1. **Clone the repository**

   ```bash
   git clone <your-repository-url>
   cd shortloom/backend
   ```

2. **Create a virtual environment**

   ```bash
   python -m venv venv
   # On Windows
   .\venv\Scripts\activate
   # On macOS/Linux
   source venv/bin/activate
   ```

3. **Install dependencies**

   ```bash
   pip install -r requirements.txt
   python -m spacy download en_core_web_sm
   ```

4. **Set up environment variables**

   Create a `.env` file in the backend directory with the following variables:

   ```
   HUGGING_FACE_API_KEY=your_hugging_face_api_key
   JWT_SECRET_KEY=your_jwt_secret_key
   ```

5. **Download Vosk model**

   Download the Vosk speech recognition model and place it in the backend directory:
   ```bash
   # Create directory for model
   mkdir -p vosk-model-small-en-us-0.15
   # Download model (example - check for latest version)
   # You may need to manually download from https://alphacephei.com/vosk/models
   ```

6. **Run with Gunicorn (Production)**

   ```bash
   gunicorn --bind 0.0.0.0:5000 server:app
   ```

   For Windows, you can use waitress instead:
   ```bash
   pip install waitress
   waitress-serve --port=5000 server:app
   ```

7. **Alternative: Run with Flask (Development)**

   ```bash
   flask run --host=0.0.0.0 --port=5000
   ```

## Frontend Deployment

### Prerequisites

- Node.js 14+ installed
- npm or yarn package manager

### Steps for Frontend Deployment

1. **Navigate to the frontend directory**

   ```bash
   cd shortloom/frontend
   ```

2. **Install dependencies**

   ```bash
   npm install
   # or
   yarn
   ```

3. **Build the production version**

   ```bash
   npm run build
   # or
   yarn build
   ```

4. **Serve the built files**

   You can serve the built files using a static file server like `serve`:

   ```bash
   npm install -g serve
   serve -s dist
   ```

## Production Deployment Options

### Option 1: Traditional VPS/Dedicated Server

1. **Set up a server** with Ubuntu/Debian
2. **Install Nginx** as a reverse proxy
3. **Configure Nginx** to serve the frontend and proxy API requests to the backend

   Example Nginx configuration:

   ```nginx
   server {
       listen 80;
       server_name yourdomain.com;

       # Frontend
       location / {
           root /path/to/shortloom/frontend/dist;
           try_files $uri $uri/ /index.html;
       }

       # Backend API
       location /api/ {
           proxy_pass http://localhost:5000/;
           proxy_set_header Host $host;
           proxy_set_header X-Real-IP $remote_addr;
       }
   }
   ```

4. **Set up SSL** with Let's Encrypt
5. **Use systemd** to manage the backend service

### Option 2: Docker Deployment

Create a `Dockerfile` for the backend:

```dockerfile
FROM python:3.9-slim

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
RUN python -m spacy download en_core_web_sm

COPY . .

EXPOSE 5000

CMD ["gunicorn", "--bind", "0.0.0.0:5000", "server:app"]
```

Create a `Dockerfile` for the frontend:

```dockerfile
# Build stage
FROM node:16-alpine as build

WORKDIR /app

COPY package*.json ./
RUN npm install

COPY . .
RUN npm run build

# Production stage
FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
```

Create a `docker-compose.yml` file:

```yaml
version: '3'

services:
  backend:
    build: ./backend
    ports:
      - "5000:5000"
    volumes:
      - ./backend:/app
    env_file:
      - ./backend/.env

  frontend:
    build: ./frontend
    ports:
      - "80:80"
    depends_on:
      - backend
```

### Option 3: Cloud Deployment

- **Backend**: Deploy to services like Heroku, AWS Elastic Beanstalk, or Google Cloud Run
- **Frontend**: Deploy to services like Netlify, Vercel, or AWS S3 + CloudFront

## Continuous Integration/Deployment

Set up CI/CD pipelines using GitHub Actions, GitLab CI, or Jenkins to automate the deployment process.

## Monitoring and Maintenance

1. Set up logging with tools like ELK Stack or Prometheus + Grafana
2. Implement health checks for both frontend and backend
3. Set up automated backups for the database
4. Implement a rollback strategy for failed deployments

## Security Considerations

1. Keep all dependencies updated
2. Use environment variables for sensitive information
3. Implement rate limiting for API endpoints
4. Set up proper CORS configuration
5. Use HTTPS for all communications
6. Regularly audit the application for security vulnerabilities