/**
 * @file main_txlog.c
 * @brief Composition-root glue: the transmit log (2026-12-07, private build).
 *        tx_log knows nothing of obd_chip or can_manager; this file hands
 *        their hooks to it and writes the lines only main can: why the boot
 *        happened, when the clock became right, what the CAN counters did
 *        (only when one moved), and the battery at the edges of a run.
 *        Everything is task context: the hooks copy into a PSRAM ring and
 *        the SD card is touched by tx_log's own writer.
 */
#include <inttypes.h>
#include <stdio.h>
#include <string.h>
#include <sys/time.h>

#include "esp_log.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

#include "battery_monitor.h"
#include "can_manager.h"
#include "obd_chip.h"
#include "restart_tracker.h"
#include "rtc_manager.h"
#include "tx_log.h"

#include "main_txlog.h"

#define TXLOG_TASK_STACK  4096 /* internal: snprintf of floats, ADC read */
#define TXLOG_STATS_S     30
#define TXLOG_FLUSH_MS    1500 /* a pre-restart hook returns in ~2 s */
#define TXLOG_SLEEP_MS    3000

static const char *TAG = "main_txlog";

/* the counters a stats line is written for; a snapshot equal to the last
 * one writes nothing (a bus that does not move makes no lines) */
typedef struct
{
    uint32_t tx, done, retries, lost, arb, bus_errors, tx_errors;
    uint32_t rx_bad, form, other, deaf, switches, refused, gated;
    uint32_t baud_kbps;
    uint32_t listen_only;
} stats_snap_t;

static stats_snap_t s_prev;
static bool s_have_prev;
static bool s_clock_noted;
static bool s_volts_pending; /* the boot line had no reading */
static TaskHandle_t s_task;

/** "12.34" or "n/a". */
static void volts_text(char *out, size_t cap)
{
    float v = 0;

    if (battery_monitor_read_now(&v) == ESP_OK)
    {
        snprintf(out, cap, "%.2f", (double)v);
    }
    else
    {
        snprintf(out, cap, "n/a");
    }
}

static void stats_snapshot(void)
{
    can_manager_status_t st;

    if (can_manager_status(&st) != ESP_OK || !st.running)
    {
        return;
    }

    stats_snap_t now =
    {
        .tx = st.stats.tx_count, .done = st.stats.tx_done,
        .retries = st.stats.tx_retries, .lost = st.stats.tx_lost,
        .arb = st.stats.arb_lost, .bus_errors = st.stats.bus_errors,
        .tx_errors = st.stats.tx_errors, .rx_bad = st.stats.rx_bad,
        .form = st.stats.err_form, .other = st.stats.err_other,
        .deaf = st.stats.rx_deaf, .switches = st.link.switches,
        .refused = st.stats.tx_refused, .gated = st.stats.tx_gated,
        .baud_kbps = st.baud_kbps, .listen_only = st.link.listen_only ? 1u : 0u,
    };

    if (s_have_prev && memcmp(&now, &s_prev, sizeof(now)) == 0)
    {
        return;
    }

    char volts[12];

    volts_text(volts, sizeof(volts));
    tx_log_note("can stats tx=%lu done=%lu retry=%lu lost=%lu arb=%lu "
                "buserr=%lu txerr=%lu rxbad=%lu form=%lu other=%lu "
                "deaf=%lu switches=%lu refused=%lu gated=%lu %s %lukbps "
                "volts=%s",
                (unsigned long)now.tx, (unsigned long)now.done,
                (unsigned long)now.retries, (unsigned long)now.lost,
                (unsigned long)now.arb, (unsigned long)now.bus_errors,
                (unsigned long)now.tx_errors, (unsigned long)now.rx_bad,
                (unsigned long)now.form, (unsigned long)now.other,
                (unsigned long)now.deaf, (unsigned long)now.switches,
                (unsigned long)now.refused, (unsigned long)now.gated,
                now.listen_only != 0 ? "listen-only" : "normal",
                (unsigned long)now.baud_kbps, volts);
    s_prev = now;
    s_have_prev = true;
}

/** What the log itself lost, when that moves. */
static void log_health_snapshot(void)
{
    static uint32_t prev_lost;
    static uint32_t prev_drops;
    static uint32_t prev_errors;
    tx_log_stats_t st;

    tx_log_get_stats(&st);

    if (st.lost_lines == prev_lost && st.lock_drops == prev_drops &&
        st.write_errors == prev_errors)
    {
        return;
    }

    prev_lost = st.lost_lines;
    prev_drops = st.lock_drops;
    prev_errors = st.write_errors;
    tx_log_note("txlog health lost=%lu lock_drops=%lu ring_dropped=%lu "
                "write_errors=%lu pending=%lu",
                (unsigned long)st.lost_lines, (unsigned long)st.lock_drops,
                (unsigned long)st.dropped_lines,
                (unsigned long)st.write_errors,
                (unsigned long)st.ring_pending);
}

static void note_clock_valid(void)
{
    struct timeval tv;

    s_clock_noted = true;
    tx_log_set_clock_valid(true);
    gettimeofday(&tv, NULL);
    tx_log_note("clock valid epoch_ms=%lld at uptime_ms=%lu",
                (long long)tv.tv_sec * 1000 + tv.tv_usec / 1000,
                (unsigned long)(esp_timer_get_time() / 1000));
}

static void txlog_task(void *arg)
{
    uint32_t tick = 0;

    (void)arg;

    for (;;)
    {
        vTaskDelay(pdMS_TO_TICKS(1000));
        tick++;

        if (!s_clock_noted && rtc_manager_time_valid())
        {
            note_clock_valid();
        }

        if (s_volts_pending)
        {
            float v = 0;

            if (battery_monitor_voltage(&v) == ESP_OK)
            {
                s_volts_pending = false;
                tx_log_note("volts=%.2f", (double)v);
            }
        }

        if (tick % TXLOG_STATS_S == 0)
        {
            stats_snapshot();
            log_health_snapshot();
        }
    }
}

/** A planned restart: write down why and get the lines onto the card. */
static void on_pre_restart(restart_tracker_planned_reason_t reason,
                           restart_tracker_source_t source, uint32_t flags)
{
    (void)flags;
    tx_log_note("restart planned reason=%s source=%s",
                restart_tracker_planned_reason_to_str(reason),
                restart_tracker_source_to_str(source));
    (void)tx_log_suspend_files(TXLOG_FLUSH_MS);
}

esp_err_t main_txlog_init(void)
{
    restart_tracker_record_t rec;
    bool have_rec = (restart_tracker_get_latest_record(&rec) == ESP_OK);

    /* the file id comes from the card, not from rec.sequence (that count
       restarts at 1 after a power cycle) */
    esp_err_t err = tx_log_init();

    if (err != ESP_OK)
    {
        return err;
    }

    obd_uart_set_tx_hook(tx_log_chip_bytes);
    can_manager_set_tx_hook(tx_log_can_frame);
    can_manager_set_note_hook(tx_log_note_text);

    char volts[12];

    volts_text(volts, sizeof(volts));
    s_volts_pending = (strcmp(volts, "n/a") == 0);

    if (have_rec)
    {
        tx_log_note("boot reset=%s planned=%s boot_count=%lu volts=%s",
                    restart_tracker_reset_reason_to_str(
                        rec.actual_reset_reason),
                    rec.was_planned
                        ? restart_tracker_planned_reason_to_str(
                              (restart_tracker_planned_reason_t)
                                  rec.planned_reason)
                        : "none",
                    (unsigned long)rec.sequence, volts);
    }
    else
    {
        tx_log_note("boot reset=? planned=? boot_count=? volts=%s", volts);
    }

    return ESP_OK;
}

esp_err_t main_txlog_start(void)
{
    if (s_task != NULL)
    {
        return ESP_OK;
    }

    (void)restart_tracker_add_pre_restart_hook(on_pre_restart);

    if (xTaskCreate(txlog_task, "txlog", TXLOG_TASK_STACK, NULL, 1,
                    &s_task) != pdPASS)
    {
        ESP_LOGW(TAG, "txlog task not started");
        return ESP_FAIL;
    }

    return ESP_OK;
}

void main_txlog_sleep_begin(void)
{
    stats_snapshot();
    tx_log_note("sleep entering");
}

void main_txlog_sleep_flush(void)
{
    char volts[12];

    volts_text(volts, sizeof(volts));
    tx_log_note("sleep volts=%s", volts);
    /* the writer is idle after this and will not touch /sd again: the card
       can be unmounted */
    (void)tx_log_suspend_files(TXLOG_SLEEP_MS);
}
