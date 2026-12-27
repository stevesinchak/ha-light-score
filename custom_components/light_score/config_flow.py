"""Set up Light Score from the settings page."""

from typing import Any

from homeassistant.config_entries import ConfigFlow, ConfigFlowResult

from .const import DOMAIN


class LightScoreConfigFlow(ConfigFlow, domain=DOMAIN):
    """There is nothing to configure, only to confirm."""

    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Ask for confirmation, then finish."""
        if user_input is None:
            return self.async_show_form(step_id="user")
        return self.async_create_entry(title="Light Score", data={})
