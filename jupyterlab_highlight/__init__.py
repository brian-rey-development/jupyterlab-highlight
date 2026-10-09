try:
    from ._version import __version__
except ImportError:
    # Importing from a source checkout that was never built or installed.
    import warnings

    warnings.warn(
        "Importing 'jupyterlab_highlight' outside a proper installation.", stacklevel=2
    )
    __version__ = "dev"


def _jupyter_labextension_paths():
    return [{"src": "labextension", "dest": "jupyterlab-highlight"}]
