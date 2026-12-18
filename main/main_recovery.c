/** @file main_recovery.c
 *  @brief Recovery mode in the composition root (see the header).
 */
#include "main_recovery.h"

#include <stdio.h>
#include <sys/stat.h>

#include "esp_log.h"

#include "addon_manager.h"
#include "event_manager.h"
#include "external_storage.h"
#include "restart_tracker.h"
#include "security_log.h"

static const char *TAG = "main";

static security_log_via_t via_of(restart_tracker_source_t source)
{
    switch (source)
    {
        case RESTART_TRACKER_SOURCE_WEB_UI:
        case RESTART_TRACKER_SOURCE_CONFIG_SERVER:
            return SECURITY_LOG_VIA_HTTP;
        case RESTART_TRACKER_SOURCE_CMDLINE:
        case RESTART_TRACKER_SOURCE_CONSOLE:
            return SECURITY_LOG_VIA_CONSOLE;
        case RESTART_TRACKER_SOURCE_BUTTON:
            return SECURITY_LOG_VIA_BUTTON;
        default:
            return SECURITY_LOG_VIA_DEVICE;
    }
}

/* the card's probe: a slow card mounts in about a second */
#define MAIN_RECOVERY_CARD_WAIT_MS 3000U

static void on_recovery(restart_tracker_recovery_event_t event,
                        restart_tracker_source_t source, const char *detail)
{
    security_log_event(SECURITY_LOG_RECOVERY, via_of(source), NULL, detail);

    /* a clear removes the card's file whether or not it decided this
       start (the card may have come late): else the next start holds
       again. SD over its own bus: no flash, any stack. */
    if (event == RESTART_TRACKER_RECOVERY_CLEARED &&
        external_storage_is_mounted() && remove(MAIN_RECOVERY_FILE) == 0)
    {
        ESP_LOGW(TAG, "%s removed", MAIN_RECOVERY_FILE);
    }
}

void main_recovery_wire(void)
{
    restart_tracker_set_recovery_hook(on_recovery);
}

void main_recovery_start(bool sd_ok)
{
    struct stat st;

    /* the card's start returns before its probe: wait for the verdict (no
       card: at once) */
    if (sd_ok && !external_storage_wait_settled(MAIN_RECOVERY_CARD_WAIT_MS))
    {
        ESP_LOGW(TAG, "the card's probe took over %u ms: %s not looked for",
                 (unsigned)MAIN_RECOVERY_CARD_WAIT_MS, MAIN_RECOVERY_FILE);
    }

    if (sd_ok && external_storage_is_mounted() &&
        stat(MAIN_RECOVERY_FILE, &st) == 0)
    {
        ESP_LOGW(TAG, "%s is on the card: recovery mode, the add-ons and "
                 "the rules held", MAIN_RECOVERY_FILE);
        restart_tracker_recovery_force_file(MAIN_RECOVERY_FILE);
    }

    /* the decision of this start, before ext_manager's packs (the add-on
       engine asks again and gets the same answer) and the rules */
    const char *why = restart_tracker_recovery_check(ADDON_MANAGER_TASK_NAME);

    if (why != NULL &&
        restart_tracker_recovery_level() >= RESTART_TRACKER_RECOVERY_RULES)
    {
        esp_err_t err = event_manager_hold_rules(why);

        if (err != ESP_OK)
        {
            ESP_LOGE(TAG, "the rules could not be held: %s",
                     esp_err_to_name(err));
        }
    }
}
