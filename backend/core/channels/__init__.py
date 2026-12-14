class ProviderError(Exception):
    """A provider rejected the request, or it isn't configured. Message is shown to the admin."""


def env_required(name):
    import os
    v = os.getenv(name, '').strip()
    if not v:
        raise ProviderError(f'{name} is not set in the backend .env')
    return v
