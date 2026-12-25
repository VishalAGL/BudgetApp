# Serves the static dashboard with nginx on port 8080.
FROM nginx:1.27-alpine
COPY web/ /usr/share/nginx/html/
RUN printf 'server {\n listen 8080;\n root /usr/share/nginx/html;\n location / { try_files $uri $uri/ =404; }\n location ~ \\.(json|js)$ { add_header Cache-Control "no-cache"; }\n}\n' > /etc/nginx/conf.d/default.conf
EXPOSE 8080
