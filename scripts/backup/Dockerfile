FROM postgres:15-alpine

RUN apk add --no-cache bash aws-cli age curl coreutils util-linux tar tzdata
COPY *.sh /opt/backup/
RUN chmod 755 /opt/backup/*.sh \
    && mkdir -p /var/lib/backup \
    && echo '0 7,9,13,15 * * * /bin/bash /opt/backup/run.sh >> /proc/1/fd/1 2>> /proc/1/fd/2' > /etc/crontabs/root

# 07:00/09:00/13:00/15:00 UTC = 12:00/14:00/18:00/20:00 Asia/Qyzylorda.
ENV TZ=UTC
ENTRYPOINT []
CMD ["crond", "-f", "-l", "2"]
