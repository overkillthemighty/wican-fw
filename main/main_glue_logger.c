/**
 * @file main_glue_logger.c
 * @brief Composition glue: an add-on's `logger.write(name, number)` into
 *        the data logger's params stream (2026-12-18). addon_manager knows
 *        nothing of data_logger: it calls the sink installed here.
 *
 *        The add-on's number is recorded as `<add-on id>.<name>` (the
 *        source and the name are the add-on's own, already checked by
 *        addon_manager: 1 to 15 and 1 to 31 characters). The parameter is
 *        registered once per (source, name) and its handle cached; the
 *        logger's own on/off gate decides whether a row is kept
 *        (data_logger_write() refuses while it is off, and the add-on's
 *        write answers false, reason `refused`). No setting of its own.
 *        Runs on the addon_run task; never blocks.
 */
#include <stddef.h>
#include <string.h>

#include "esp_attr.h"

#include "addon_manager.h"
#include "data_logger.h"

#include "main_glue.h"

#define SINK_CACHE_MAX (ADDON_MAX * 16)    /* every add-on's 16 names */

typedef struct
{
    char       source[ADDON_ID_LEN];
    char       name[32];
    dl_param_t param;
} sink_entry_t;

static sink_entry_t s_cache[SINK_CACHE_MAX] EXT_RAM_BSS_ATTR;
static size_t s_n_cache;

static esp_err_t cached_param(const char *source, const char *name,
                              dl_param_t *out)
{
    for (size_t i = 0; i < s_n_cache; i++)
    {
        if (strcmp(s_cache[i].source, source) == 0 &&
            strcmp(s_cache[i].name, name) == 0)
        {
            *out = s_cache[i].param;
            return ESP_OK;
        }
    }

    esp_err_t err = data_logger_register_param(source, name, out);

    if (err == ESP_OK && s_n_cache < SINK_CACHE_MAX)
    {
        sink_entry_t *e = &s_cache[s_n_cache++];

        strlcpy(e->source, source, sizeof(e->source));
        strlcpy(e->name, name, sizeof(e->name));
        e->param = *out;
    }

    return err;     /* a full cache only costs a lookup the next time */
}

static esp_err_t addon_logger_out(const char *source, const char *name,
                                  double value)
{
    dl_param_t param;
    esp_err_t err = cached_param(source, name, &param);

    return (err == ESP_OK) ? data_logger_write(param, value) : err;
}

void main_glue_wire_addon_logger(void)
{
    addon_manager_set_logger_sink(addon_logger_out);
}
