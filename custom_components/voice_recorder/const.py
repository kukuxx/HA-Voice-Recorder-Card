"""Constants for voice recorder integration."""

DOMAIN = "voice_recorder"
CONF_ENTRY_NAME = "entry_name"
DEFAULT_ENTRY_NAME = "voice-recorder"
CONF_SAVE_PATH = "save_path"
CONF_REMOVE = "remove"

NAME = "name"
SAVE_PATH = "save_path"
RECORDER_VER = "recorder_ver"
TASK_CANCEL = "task_cancel"

DEFAULT_SAVE_PATH = "/config/www/recordings"
BASE_URL = "/voice-recorder"
CARD_URL = "voice-recorder-card.js"
RECORDER_SCRIPT = "recorder.mp3.min.js"
LANGUAGE_SCRIPT = "en-US.js"
FRONTEND_URL = f"{BASE_URL}/{CARD_URL}"
