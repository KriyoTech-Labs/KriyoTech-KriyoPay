"""
Custom error handlers for consistent JSON error responses.
"""
import logging
from django.conf import settings
from django.http import JsonResponse
from django.utils.decorators import method_decorator
from django.views import View
from django.views.decorators.csrf import csrf_exempt

logger = logging.getLogger("security.errors")


@method_decorator(csrf_exempt, name="dispatch")
class BaseErrorView(View):
    """Base class for error handlers - returns JSON for API, HTML for browser."""

    status_code = 500
    error_code = "SERVER_ERROR"
    message = "An unexpected error occurred."

    def get(self, request, exception=None):
        return self._respond(request)

    def post(self, request, exception=None):
        return self._respond(request)

    def _respond(self, request):
        # Log the error
        logger.warning(
            "Error %s: %s - Path: %s - Method: %s - IP: %s",
            self.status_code,
            self.error_code,
            request.path,
            request.method,
            self._get_client_ip(request),
            extra={
                "status_code": self.status_code,
                "error_code": self.error_code,
                "path": request.path,
                "method": request.method,
                "client_ip": self._get_client_ip(request),
            }
        )

        # Return JSON for API requests, HTML for browser
        if request.path.startswith("/api/") or request.headers.get("Accept") == "application/json":
            return JsonResponse(
                {
                    "error": {
                        "code": self.error_code,
                        "message": self.message,
                        "status": self.status_code,
                    }
                },
                status=self.status_code,
            )

        # Fallback HTML response
        from django.template.loader import render_to_string
        html = render_to_string(
            "errors/base.html",
            {"status_code": self.status_code, "error_code": self.error_code, "message": self.message},
            request=request,
        )
        from django.http import HttpResponse
        return HttpResponse(html, status=self.status_code, content_type="text/html")

    def _get_client_ip(self, request):
        x_forwarded_for = request.META.get("HTTP_X_FORWARDED_FOR")
        if x_forwarded_for:
            return x_forwarded_for.split(",")[0].strip()
        return request.META.get("REMOTE_ADDR", "-")


class BadRequestView(BaseErrorView):
    status_code = 400
    error_code = "BAD_REQUEST"
    message = "The request was invalid or malformed."


class PermissionDeniedView(BaseErrorView):
    status_code = 403
    error_code = "PERMISSION_DENIED"
    message = "You do not have permission to access this resource."


class PageNotFoundView(BaseErrorView):
    status_code = 404
    error_code = "NOT_FOUND"
    message = "The requested resource was not found."


class ServerErrorView(BaseErrorView):
    status_code = 500
    error_code = "SERVER_ERROR"
    message = "An internal server error occurred. Please try again later."


# Function-based handlers for Django's handler400/403/404/500
def bad_request(request, exception=None):
    return BadRequestView()._respond(request)


def permission_denied(request, exception=None):
    return PermissionDeniedView()._respond(request)


def page_not_found(request, exception=None):
    return PageNotFoundView()._respond(request)


def server_error(request):
    return ServerErrorView()._respond(request)