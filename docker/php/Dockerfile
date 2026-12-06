FROM php:8.4-cli

RUN apt-get update \
    && apt-get install -y --no-install-recommends git unzip libzip-dev \
    && docker-php-ext-install pdo_mysql zip \
    && rm -rf /var/lib/apt/lists/*

# Allow the build form's uploads: up to 10 files of 10 MB each.
RUN { \
      echo 'upload_max_filesize=10M'; \
      echo 'post_max_size=110M'; \
      echo 'max_file_uploads=20'; \
      echo 'memory_limit=512M'; \
    } > /usr/local/etc/php/conf.d/uploads.ini

COPY --from=composer:2 /usr/bin/composer /usr/bin/composer

WORKDIR /var/www/backend

# Speed: cache compiled PHP between requests. The code is bind-mounted from Windows, where every
# file read is slow, so recheck files for changes only every 2 seconds.
RUN docker-php-ext-enable opcache 2>/dev/null || true; { \
      echo 'opcache.enable=1'; \
      echo 'opcache.enable_cli=1'; \
      echo 'opcache.memory_consumption=256'; \
      echo 'opcache.interned_strings_buffer=16'; \
      echo 'opcache.max_accelerated_files=30000'; \
      echo 'opcache.validate_timestamps=1'; \
      echo 'opcache.revalidate_freq=2'; \
      echo 'realpath_cache_size=4096K'; \
      echo 'realpath_cache_ttl=600'; \
    } > /usr/local/etc/php/conf.d/speed.ini
