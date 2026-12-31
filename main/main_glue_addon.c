/*
 * This file is part of the MeatPi components project.
 *
 * Copyright (C) 2022-2026 MeatPi Electronics.
 * Written by Ali Slim <ali@meatpi.com>
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU Affero General Public License for more details.
 *
 * You should have received a copy of the GNU Affero General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
 */

/**
 * @file main_glue_addon.c
 * @brief Composition glue (2026-12-30): the three providers addon_update
 *        asks for. The firmware updater's address, certificate set and
 *        channel (fw_update knows no add-ons and addon_update does not
 *        depend on fw_update), the uplink word and whether it costs mobile
 *        data (the same one fw_update uses), and whether a firmware image
 *        is on its way or an OTA upload is running (an add-on job waits).
 *        And (2026-12-30) the HA push's add-on update keys: the summary of
 *        addon_update goes to ha_webhooks as its provider.
 */
#include <stdbool.h>
#include <string.h>

#include "esp_err.h"

#include "addon_manager.h"
#include "addon_update.h"
#include "fw_update.h"
#include "ha_webhooks.h"
#include "ota_manager.h"

#include "main_glue.h"

static bool addon_source(addon_update_source_t *out)
{
    fw_update_source_t src;

    memset(out, 0, sizeof(*out));

    if (fw_update_get_source(&src) != ESP_OK)
    {
        return false;
    }

    strlcpy(out->base_url, src.base_url, sizeof(out->base_url));
    strlcpy(out->cert_set, src.cert_set, sizeof(out->cert_set));
    strlcpy(out->channel, src.channel, sizeof(out->channel));
    return true;
}

static bool addon_busy(void)
{
    return fw_update_busy() || ota_manager_busy();
}

void main_glue_wire_addon_update(void)
{
    (void)addon_update_set_source_provider(addon_source);
    (void)addon_update_set_uplink_provider(main_glue_uplink);
    (void)addon_update_set_busy_provider(addon_busy);
    (void)ha_webhooks_set_addon_provider(addon_update_ha_summary);
}

const char *main_glue_addon_install_hold(void)
{
    if (addon_manager_install_busy() || addon_update_installing())
    {
        return "an add-on is being installed";
    }

    return NULL;
}
