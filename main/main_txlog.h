/** @file main_txlog.h
 *  @brief Composition-root glue (2026-12-07, private build): the transmit
 *         log (components/tx_log). Hooks the OBD chip's UART and the CAN
 *         driver's transmit into it and writes the boot / clock / stats /
 *         sleep lines. */
#pragma once

#include "esp_err.h"

/** Start the log and install the hooks. Call after restart_tracker_init()
 *  and BEFORE obd_chip_start()/can_manager_start() so the chip bring-up and
 *  the node's first mode lines are captured. */
esp_err_t main_txlog_init(void);

/** The 1 s task: the clock-valid line, the first battery reading, the 30 s
 *  CAN stats snapshots; and the planned-restart flush. Call after
 *  battery_monitor_start(). */
esp_err_t main_txlog_start(void);

/** First thing of the sleep sequence: a stats snapshot (the bus is still
 *  up) and a "sleep entering" line. */
void main_txlog_sleep_begin(void);

/** Last thing before the SD card goes down: the volts line, then flush and
 *  suspend the writer (it never touches /sd again). */
void main_txlog_sleep_flush(void);
