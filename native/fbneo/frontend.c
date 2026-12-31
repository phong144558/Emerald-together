#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "libretro.h"

static uint16_t g_input[2];
static uint8_t *g_pixels;
static unsigned g_width;
static unsigned g_height;
static unsigned g_pitch;
static unsigned g_bpp = 2;
static enum retro_pixel_format g_fmt = RETRO_PIXEL_FORMAT_RGB565;
static char g_system_dir[] = "/system";
static char g_save_dir[] = "/save";

static void video_refresh(const void *data, unsigned width, unsigned height, size_t pitch) {
  if (!data) return;
  g_width = width;
  g_height = height;
  g_pitch = (unsigned)pitch;
  size_t bytes = (size_t)height * pitch;
  free(g_pixels);
  g_pixels = (uint8_t *)malloc(bytes);
  if (g_pixels) memcpy(g_pixels, data, bytes);
}

static void audio_sample(int16_t left, int16_t right) {
  (void)left;
  (void)right;
}

static size_t audio_batch(const int16_t *data, size_t frames) {
  (void)data;
  return frames;
}

static void input_poll(void) {}

static int16_t input_state(unsigned port, unsigned device, unsigned index, unsigned id) {
  (void)index;
  if (port > 1 || device != RETRO_DEVICE_JOYPAD) return 0;
  uint16_t bits = g_input[port];
  if (id == RETRO_DEVICE_ID_JOYPAD_MASK) return (int16_t)bits;
  if (id < 16) return (bits & (1u << id)) ? 1 : 0;
  return 0;
}

static bool environment(unsigned cmd, void *data) {
  switch (cmd) {
    case RETRO_ENVIRONMENT_GET_SYSTEM_DIRECTORY:
    case RETRO_ENVIRONMENT_GET_SAVE_DIRECTORY:
      *(const char **)data = cmd == RETRO_ENVIRONMENT_GET_SYSTEM_DIRECTORY ? g_system_dir : g_save_dir;
      return true;
    case RETRO_ENVIRONMENT_SET_PIXEL_FORMAT:
      g_fmt = *(enum retro_pixel_format *)data;
      g_bpp = g_fmt == RETRO_PIXEL_FORMAT_XRGB8888 ? 4 : 2;
      return true;
    case RETRO_ENVIRONMENT_GET_VARIABLE: {
      struct retro_variable *var = (struct retro_variable *)data;
      var->value = NULL;
      return false;
    }
    case RETRO_ENVIRONMENT_GET_VARIABLE_UPDATE:
      *(bool *)data = false;
      return true;
    case RETRO_ENVIRONMENT_GET_LOG_INTERFACE:
      return false;
    case RETRO_ENVIRONMENT_SET_INPUT_DESCRIPTORS:
    case RETRO_ENVIRONMENT_SET_CONTROLLER_INFO:
    case RETRO_ENVIRONMENT_SET_MEMORY_MAPS:
    case RETRO_ENVIRONMENT_SET_GEOMETRY:
    case RETRO_ENVIRONMENT_SET_SYSTEM_AV_INFO:
    case RETRO_ENVIRONMENT_SET_SUPPORT_NO_GAME:
      return true;
    default:
      return false;
  }
}

int fe_init(void) {
  retro_set_environment(environment);
  retro_set_video_refresh(video_refresh);
  retro_set_audio_sample(audio_sample);
  retro_set_audio_sample_batch(audio_batch);
  retro_set_input_poll(input_poll);
  retro_set_input_state(input_state);
  retro_init();
  retro_set_controller_port_device(0, RETRO_DEVICE_JOYPAD);
  retro_set_controller_port_device(1, RETRO_DEVICE_JOYPAD);
  return 0;
}

int fe_load(const char *path) {
  struct retro_game_info info;
  memset(&info, 0, sizeof(info));
  info.path = path;
  return retro_load_game(&info) ? 0 : -1;
}

void fe_run(uint16_t p1, uint16_t p2) {
  g_input[0] = p1;
  g_input[1] = p2;
  retro_run();
}

unsigned fe_serialize_size(void) {
  return (unsigned)retro_serialize_size();
}

int fe_serialize(void *data, unsigned size) {
  return retro_serialize(data, size) ? 0 : -1;
}

int fe_unserialize(const void *data, unsigned size) {
  return retro_unserialize(data, size) ? 0 : -1;
}

unsigned fe_width(void) { return g_width; }
unsigned fe_height(void) { return g_height; }
unsigned fe_pitch(void) { return g_pitch; }
unsigned fe_bpp(void) { return g_bpp; }
uint8_t *fe_pixels(void) { return g_pixels; }

void fe_reset(void) { retro_reset(); }
void fe_unload(void) { retro_unload_game(); }
