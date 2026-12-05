"""Fixed KriyoConnect identity; reseller instance modes have been retired."""
def platform_capable():
    return True


def product_name():
    return "KriyoConnect"


def export_prefix():
    return product_name().lower()
