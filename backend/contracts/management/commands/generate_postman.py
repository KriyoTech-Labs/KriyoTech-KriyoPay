"""Generate Postman collection from Django URL patterns automatically."""

from django.core.management.base import BaseCommand
from django.urls import get_resolver, URLResolver, URLPattern
import json


class Command(BaseCommand):
    help = "Generate Postman collection from Django URL patterns"

    def add_arguments(self, parser):
        parser.add_argument(
            "--output",
            type=str,
            default="postman_collection.json",
            help="Output JSON file name",
        )
        parser.add_argument(
            "--base-url",
            type=str,
            default="http://localhost:8002",
            help="Base URL for the API",
        )

    def handle(self, *args, **options):
        output_file = options["output"]
        base_url = options["base_url"]

        # Collect all URL patterns from the resolver
        resolver = get_resolver()
        url_patterns = self._extract_patterns(resolver, "")

        # Build Postman collection structure
        collection = {
            "info": {
                "name": "KriyoConnect CLM API",
                "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
                "description": "Automatically generated CLM API v1",
            },
            "item": url_patterns,
            "variable": [
                {"key": "base_url", "value": base_url, "type": "string"},
                {"key": "token", "value": "", "type": "string"},
            ],
        }

        # Write to file
        with open(output_file, "w", encoding="utf-8") as f:
            json.dump(collection, f, indent=2, ensure_ascii=False)

        self.stdout.write(
            self.style.SUCCESS(
                f"\n✅ Postman collection generated: {output_file}"
            )
        )
        self.stdout.write(
            self.style.SUCCESS(f"📊 Total endpoints: {len(url_patterns)}\n")
        )

    def _extract_patterns(self, resolver, prefix):
        """Recursively extract URL patterns and convert to Postman format."""
        items = []

        if isinstance(resolver, URLResolver):
            # URLResolver - includes other URLconf modules
            for url_pattern in resolver.url_patterns:
                items.extend(
                    self._extract_patterns(url_pattern, prefix)
                )
        elif isinstance(resolver, URLPattern):
            # URLPattern - actual route
            pattern = resolver.pattern
            pattern_string = (
                pattern.pattern
                if hasattr(pattern, "pattern")
                else str(pattern)
            )

            # Skip unwanted patterns
            skip_prefixes = [
                "admin/",
                "api-auth/",
                "__debug__",
                "select2",
            ]
            if any(pattern_string.startswith(p) for p in skip_prefixes):
                return []

            # Build full URL path
            full_url = f"{prefix}{pattern_string}"

            # Get the name attribute
            name = getattr(resolver, "name", None)

            # Skip if no meaningful name
            if not name or name.startswith("_"):
                return []

            # Determine if this is an API v1 endpoint
            is_api_v1 = full_url.startswith("/api/v1/")

            # Construct the Postman request item
            postman_item = {
                "name": name,
                "request": {
                    "method": "GET",  # Default; user will override
                    "header": [
                        {
                            "key": "Content-Type",
                            "value": "application/json",
                        }
                    ],
                    "url": {
                        "raw": f"{{{{base_url}}}}}{full_url}",
                        "host": [
                            {
                                "raw": "{{base_url}}",
                                "host": [],
                                "port": "",
                                "schema": {"type": "string", "optional": True},
                            }
                        ],
                        "path": [
                            {
                                "id": ["0"],
                                "name": "full_url",
                                "schema": {"optional": True, "type": "string"},
                            }
                        ],
                    },
                },
            }

            # Add authentication header for API endpoints
            if is_api_v1:
                postman_item["request"]["header"].append(
                    {
                        "key": "Authorization",
                        "value": "Bearer {{token}}",
                        "type": "string",
                    }
                )

            # Add description/context based on endpoint patterns
            if "contract" in full_url.lower():
                postman_item["request"]["description"] = (
                    "<p>Contract-related endpoint</p>"
                )
            elif "invoice" in full_url.lower():
                postman_item["request"]["description"] = (
                    "<p>Invoice-related endpoint</p>"
                )
            elif "auth" in full_url.lower():
                postman_item["request"]["description"] = (
                    "<p>Authentication endpoint</p>"
                )

            items.append(postman_item)

        return items
