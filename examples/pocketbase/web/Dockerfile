FROM nginx:1.30.8-alpine
ENV TZ=Europe/Istanbul
RUN apk add --no-cache tzdata
COPY nginx.conf /etc/nginx/conf.d/default.conf
# Frontend derlemesi burada çok aşamalı yapılır (git'te olmayan build/ kopyalanmaz):
# COPY --from=build /app/dist /usr/share/nginx/html
