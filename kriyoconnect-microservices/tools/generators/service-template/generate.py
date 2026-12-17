#!/usr/bin/env python3
# =============================================================================
# KriyoConnect - Service Template Generator
# =============================================================================

import argparse
import os
import shutil
import string
from pathlib import Path
from typing import Dict, Any


TEMPLATE_DIR = Path(__file__).parent / "template"


def generate_service(
    name: str,
    domain: str,
    description: str,
    output_dir: Path,
    port: int = 8000,
    author: str = "KriyoTech Platform Team",
    license: str = "Proprietary",
) -> None:
    """Generate a new service from template."""

    # Validate inputs
    if not name.replace("-", "").replace("_", "").isalnum():
        raise ValueError("Service name must be alphanumeric with hyphens/underscores")

    if domain not in ["platform", "finance", "fleet", "intelligence"]:
        raise ValueError("Domain must be one of: platform, finance, fleet, intelligence")

    service_dir = output_dir / name
    if service_dir.exists():
        raise FileExistsError(f"Service directory {service_dir} already exists")

    # Create template variables
    variables = {
        "service_name": name,
        "service_name_snake": name.replace("-", "_"),
        "service_name_kebab": name,
        "service_domain": domain,
        "service_description": description,
        "service_port": port,
        "service_author": author,
        "service_license": license,
        "service_class": "".join(word.capitalize() for word in name.replace("-", "_").split("_")),
    }

    # Copy template
    shutil.copytree(TEMPLATE_DIR, service_dir)

    # Process all files
    for file_path in service_dir.rglob("*"):
        if file_path.is_file():
            # Skip binary files
            try:
                content = file_path.read_text(encoding="utf-8")
            except UnicodeDecodeError:
                continue

            # Replace template variables
            template = string.Template(content)
            try:
                new_content = template.safe_substitute(variables)
                file_path.write_text(new_content, encoding="utf-8")
            except Exception as e:
                print(f"Warning: Failed to process {file_path}: {e}")

    # Rename files with template variables in names
    for file_path in service_dir.rglob("*"):
        if file_path.is_file() or file_path.is_dir():
            new_name = string.Template(file_path.name).safe_substitute(variables)
            if new_name != file_path.name:
                new_path = file_path.parent / new_name
                file_path.rename(new_path)

    print(f"✅ Service '{name}' generated at {service_dir}")
    print(f"📋 Next steps:")
    print(f"  1. cd {service_dir}")
    print(f"  2. Review and update generated files")
    print(f"  3. Add domain models in src/{variables['service_name_snake']}/models/")
    print(f"  4. Define API schemas in src/{variables['service_name_snake']}/schemas/")
    print(f"  5. Implement business logic in src/{variables['service_name_snake']}/services/")
    print(f"  6. Add database migrations in src/{variables['service_name_snake']}/migrations/versions/")
    print(f"  7. Write tests in tests/")
    print(f"  8. Configure Helm values in helm/{name}/values.yaml")
    print(f"  9. Add to docker-compose.yml for local development")
    print(f"  10. Register routes in platform/api-gateway/kong/routes/")


def main():
    parser = argparse.ArgumentParser(description="Generate a new KriyoConnect microservice")
    parser.add_argument("--name", required=True, help="Service name (kebab-case)")
    parser.add_argument("--domain", required=True, choices=["platform", "finance", "fleet", "intelligence"], help="Service domain")
    parser.add_argument("--description", required=True, help="Service description")
    parser.add_argument("--output-dir", default="services", help="Output directory")
    parser.add_argument("--port", type=int, default=8000, help="Service port")
    parser.add_argument("--author", default="KriyoTech Platform Team", help="Author name")
    parser.add_argument("--license", default="Proprietary", help="License")

    args = parser.parse_args()

    try:
        generate_service(
            name=args.name,
            domain=args.domain,
            description=args.description,
            output_dir=Path(args.output_dir),
            port=args.port,
            author=args.author,
            license=args.license,
        )
    except Exception as e:
        print(f"❌ Error: {e}")
        exit(1)


if __name__ == "__main__":
    main()