FROM eclipse-temurin:21-jdk

# Toolchain available inside each room's isolated terminal container.
RUN apt-get update && \
    apt-get install -y --no-install-recommends \
        python3 python3-pip python3-venv python3-dev gcc g++ && \
    rm -rf /var/lib/apt/lists/* && \
    groupadd -g 10001 runner && \
    useradd -u 10001 -g 10001 -M -d /work -s /usr/sbin/nologin runner && \
    mkdir -p /work && \
    python3 -m venv /opt/venv && \
    chown -R 10001:10001 /work /opt/venv

ENV VIRTUAL_ENV=/opt/venv
ENV PATH="/opt/venv/bin:${PATH}"
ENV HOME=/work
ENV PIP_CACHE_DIR=/tmp/pip-cache

COPY entrypoint.sh /usr/local/bin/runner-entrypoint
RUN chmod 0555 /usr/local/bin/runner-entrypoint

USER 10001:10001
WORKDIR /work
ENTRYPOINT ["/usr/local/bin/runner-entrypoint"]
