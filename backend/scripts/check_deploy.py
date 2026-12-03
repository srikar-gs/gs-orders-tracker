"""Verify a deployed instance without creating test orders or uploading files."""
import argparse
import json
import sys
from urllib.error import HTTPError, URLError
from urllib.request import urlopen


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("base_url", help="Local or deployed application URL")
    args = parser.parse_args()
    base = args.base_url.rstrip("/")
    if not base.startswith(("http://", "https://")):
        parser.error("base_url must start with http:// or https://")

    try:
        with urlopen(f"{base}/api/preflight", timeout=60) as response:
            result = json.load(response)
    except HTTPError as exc:
        try:
            checks = json.load(exc).get("detail", {}).get("checks", {})
        except (ValueError, AttributeError):
            checks = {}
        if checks:
            for name, working in checks.items():
                print(f"{name}: {'OK' if working else 'UNAVAILABLE'}", file=sys.stderr)
        else:
            print(f"Deployment check returned HTTP {exc.code}.", file=sys.stderr)
        return 1
    except (URLError, TimeoutError, ValueError) as exc:
        print(f"Could not verify the deployment: {exc}", file=sys.stderr)
        return 1

    if result.get("checks") != {"database": True, "object_storage": True}:
        print("The response did not confirm database and object storage readiness.", file=sys.stderr)
        return 1
    print("Deployment checks passed: database and Cloudflare R2 are reachable.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
