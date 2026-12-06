FROM php:8.4-fpm

ENV DEBIAN_FRONTEND=noninteractive \
    TZ=Europe/Berlin

RUN apt-get update && apt-get install -y --no-install-recommends \
      nginx supervisor nodejs npm openjdk-21-jre-headless curl ca-certificates \
      libpng-dev libjpeg62-turbo-dev libfreetype6-dev libzip-dev libicu-dev libonig-dev \
    && docker-php-ext-configure gd --with-freetype --with-jpeg \
    && docker-php-ext-install -j"$(nproc)" pdo_mysql gd intl zip mbstring exif bcmath \
    && rm -rf /var/lib/apt/lists/*

# Match the host's "bestellportal" account so the bind-mounted data keeps its ownership.
RUN groupadd -g 990 bestellportal \
    && useradd -u 999 -g 990 -M -s /usr/sbin/nologin bestellportal \
    && usermod -aG bestellportal www-data

# Portal source (release layout expected by the app)
COPY current/ /srv/bestellportal/current/
RUN chown -R 999:990 /srv/bestellportal && chmod -R g+rX /srv/bestellportal

# Invoice service (Node)
WORKDIR /opt/fischer-rechnung
COPY rechnung/package.json rechnung/package-lock.json ./
RUN npm ci --omit=dev
COPY rechnung/ ./
RUN chown -R 999:990 /opt/fischer-rechnung

# ZUGFeRD / XRechnung validators (Java)
COPY pruefer/ /opt/fischer-pruefer/
RUN chown -R 999:990 /opt/fischer-pruefer

COPY nginx.conf /etc/nginx/conf.d/portal.conf
RUN rm -f /etc/nginx/sites-enabled/default
COPY php-fpm.conf /usr/local/etc/php-fpm.d/zz-portal.conf
COPY supervisord.conf /etc/supervisor/portal.conf
COPY portal-entrypoint.sh /usr/local/bin/portal-entrypoint.sh
RUN chmod 755 /usr/local/bin/portal-entrypoint.sh

RUN mkdir -p /var/lib/bestellportal/dokumente /var/lib/bestellportal/bilder \
      /var/lib/bestellportal/rechnungen /var/lib/bestellportal/sessions \
      /var/lib/bestellportal/status /run/php /var/log/nginx \
    && touch /var/log/php-bestellportal.log \
    && chown -R 999:990 /var/lib/bestellportal /run/php /var/log/php-bestellportal.log \
    && chown -R www-data:www-data /var/log/nginx

EXPOSE 80
CMD ["/usr/local/bin/portal-entrypoint.sh"]
