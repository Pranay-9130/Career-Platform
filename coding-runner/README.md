# Isolated coding runner

Run this application only on a dedicated Linux worker with a restricted Docker daemon. Do not deploy it alongside production credentials or expose Docker's socket through the AspirePath API.

Pre-pull the fixed language images in `main.py`, set a high-entropy `ASPIRE_RUNNER_TOKEN`, install the worker requirements and run `uvicorn main:app --host 127.0.0.1 --port 8082` behind authenticated TLS/private networking. The API communicates with the worker using its server-side token. Keep network access to the worker restricted to the platform API.

Each test runs in a fresh container with no network, no host mounts, no capabilities, an unprivileged UID, a read-only root, bounded temporary files, 512 MB memory, a single CPU, a process cap and a wall-clock deadline. Language images must already exist; requests cannot select images or pass shell arguments. Docker isolation reduces exposure but is not a substitute for a hardened dedicated worker, patched runtime, resource monitoring, quotas and independent security review.

Leave the feature flag disabled until staging resource and isolation tests pass and the separate worker is provisioned. Code and test inputs are ephemeral. The API stores only summary grading results.
