# Aldgate server for a free Hugging Face Docker Space (2 vCPU, 16 GB, no card).
# Runs 4 Fiber testnet nodes (hub, ani, budi, citra) and the coordinator on 7860.
# Node keys and channel state live in a private HF dataset repo and are
# restored on boot and backed up while running (persist.py), because the
# Space disk is wiped on every restart.
FROM node:22-bookworm-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends git curl ca-certificates python3 python3-pip openssl procps \
 && pip3 install --no-cache-dir --break-system-packages "huggingface_hub>=0.30" \
 && npm install -g pnpm@11.20.0 \
 && rm -rf /var/lib/apt/lists/*

ARG FNN_VERSION=v0.10.1
RUN mkdir -p /tmp/fnn \
 && curl -fsSL "https://github.com/nervosnetwork/fiber/releases/download/${FNN_VERSION}/fnn_${FNN_VERSION}-x86_64-linux-portable.tar.gz" | tar -xz -C /tmp/fnn \
 && mv "$(find /tmp/fnn -type f -name fnn | head -1)" /usr/local/bin/fnn \
 && chmod +x /usr/local/bin/fnn && rm -rf /tmp/fnn \
 && fnn --version

# Hugging Face runs the container as uid 1000, which is "node" in this image.
USER node
ENV HOME=/home/node PATH=/home/node/.local/bin:$PATH
WORKDIR /home/node

# Rebuild the code layer whenever main moves on GitHub.
ADD --chown=node https://api.github.com/repos/angelraph/aldgate/git/refs/heads/main /home/node/main-ref.json
RUN git clone --depth 1 https://github.com/angelraph/aldgate.git app \
 && cd app && pnpm install --frozen-lockfile --filter "@aldgate/coordinator..."

COPY --chown=node start.sh persist.py /home/node/
RUN chmod +x /home/node/start.sh

EXPOSE 7860
CMD ["/home/node/start.sh"]
