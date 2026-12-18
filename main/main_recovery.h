/** @file main_recovery.h
 *  @brief Recovery mode in the composition root (restart_tracker, "Recovery
 *         mode"; 2026-12-18): the security log's record of it, the file on
 *         the SD card that asks for it, and the rules held at level 2.
 *
 *         The off switch without the web: a file named `wican_recovery` in
 *         the card's top folder (/sd/wican_recovery, any content, even
 *         empty) makes the start hold the add-ons and the rules. Clearing
 *         recovery mode (POST /api/recovery/clear, `restart_tracker
 *         --recovery-clear`) removes the file. */
#pragma once

#include <stdbool.h>

/** The file the card may carry. */
#define MAIN_RECOVERY_FILE "/sd/wican_recovery"

/** In the init pass: the security log hears what recovery mode does. */
void main_recovery_wire(void);

/** Right after the card's start and before anything a user added starts
 *  (ext_manager's packs, the rules): the file, the decision, the rules'
 *  hold. @p sd_ok: the card's start returned OK. */
void main_recovery_start(bool sd_ok);
