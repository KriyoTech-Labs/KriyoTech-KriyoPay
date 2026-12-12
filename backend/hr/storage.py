from pathlib import Path

from django.conf import settings
from django.core.files.storage import FileSystemStorage, Storage
from django.utils.deconstruct import deconstructible


@deconstructible
class HRPrivateStorage(Storage):
    """Private HR file backend; local files are outside MEDIA_ROOT and never get public URLs."""

    def _backend(self):
        if getattr(settings, 'STORAGE_BACKEND', 'local') == 's3':
            from storages.backends.s3boto3 import S3Boto3Storage

            return S3Boto3Storage(
                location='private/hr',
                default_acl='private',
                querystring_auth=True,
                file_overwrite=False,
            )
        return FileSystemStorage(
            location=Path(settings.BASE_DIR) / 'private_hr_documents',
            file_permissions_mode=0o600,
            directory_permissions_mode=0o700,
        )

    def _open(self, name, mode='rb'):
        return self._backend().open(name, mode)

    def _save(self, name, content):
        return self._backend().save(name, content)

    def delete(self, name):
        return self._backend().delete(name)

    def exists(self, name):
        return self._backend().exists(name)

    def listdir(self, path):
        return self._backend().listdir(path)

    def size(self, name):
        return self._backend().size(name)

    def path(self, name):
        return self._backend().path(name)

    def url(self, name):
        raise ValueError('HR documents are available only through authenticated Connect routes.')


hr_private_storage = HRPrivateStorage()
