import logging
from urllib.parse import urlparse, parse_qs

from homeassistant.components.frontend import add_extra_js_url
from homeassistant.components.http import StaticPathConfig

from .const import (
    DOMAIN, 
    BASE_URL,
    FRONTEND_URL,
    LANGUAGE_SCRIPT,
    RECORDER_SCRIPT,
    RECORDER_VER,
    CARD_URL,
)

_LOGGER = logging.getLogger(__name__)


async def async_register_frontend_paths(hass):
    """Register static paths for the lifetime of Home Assistant."""
    await hass.http.async_register_static_paths(
        [
            StaticPathConfig(
                f"{BASE_URL}/{filename}",
                hass.config.path(f"custom_components/{DOMAIN}/{filename}"),
                False,
            )
            for filename in (CARD_URL, RECORDER_SCRIPT, LANGUAGE_SCRIPT)
        ]
    )
    _LOGGER.info("Registered static paths for %s", BASE_URL)


async def async_setup_frontend(hass, entity_id):
    """Setup the custom Lovelace card."""
    version = hass.data[DOMAIN][entity_id][RECORDER_VER]

    try:

        if (lovelace_data := hass.data.get("lovelace")) is None:
            _LOGGER.warning("Can not access the lovelace data")
            return

        resources = lovelace_data.resources
        frontend_added = False

        if not resources.loaded:
            await resources.async_load()
            resources.loaded = True

        for r in resources.async_items():
            if (r_url := r["url"]).startswith(FRONTEND_URL):
                frontend_added = True

                if Comparison_version(r_url, version):
                    _LOGGER.info(
                        "Resource %s is already the latest version.",
                        r_url
                    )
                    continue
                else:
                    new_url = FRONTEND_URL + f"?ver={version}"
                    await resources.async_update_item(
                        r["id"], {"url": new_url}
                    )
                    _LOGGER.info(
                        "Updating existing resource: %s to %s",
                        r_url,
                        new_url
                    )
                    
            elif r_url.startswith(CARD_URL):
                await resources.async_delete_item(r["id"])
                _LOGGER.info("Deleted outdated resource: %s", r_url)

        if not frontend_added:
            if getattr(resources, "async_create_item", None):
                await resources.async_create_item(
                    {
                        "res_type": "module",
                        "url": FRONTEND_URL + f"?ver={version}",
                    }
                )
                _LOGGER.info(
                    "Added new resource with version %s: %s",
                    version,
                    FRONTEND_URL
                )
    except Exception as e:
        _LOGGER.error("Failed to setup the custom card: %s", e, exc_info=True)


async def async_del_frontend(hass):
    """Delete the custom Lovelace card resources."""
    try:
        if (lovelace_data := hass.data.get("lovelace")) is None:
            _LOGGER.warning("Can not access the lovelace data")
            return

        resources = lovelace_data.resources

        if not resources.loaded:
            await resources.async_load()
            resources.loaded = True

        for r in resources.async_items():
            if (r_url := r["url"]).startswith(FRONTEND_URL):
                await resources.async_delete_item(r["id"])
                _LOGGER.info("Deleted resource: %s", r_url)
                return
    except Exception as e:
        _LOGGER.error("Failed to delete resources: %s", e, exc_info=True)


def Comparison_version(url, version):
    """Extract the version from the query string of a URL."""
    try:
        parsed_url = urlparse(url)
        query_params = parse_qs(parsed_url.query)
        # Default to 0 if 'ver' is missing
        ver_str = query_params.get("ver", ["0"])[0]
        return ver_str == version
    except Exception as e:
        _LOGGER.warning("Error checking version in URL: %s, error: %s", url, e)
        return False
