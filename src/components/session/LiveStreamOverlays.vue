<template>
  <div>
    <!-- Live stream notification overlay (supports multi-line text and stacked banners) -->
    <div v-if="liveNotifications.length" class="live-notification-stack">
      <v-sheet
        v-for="notification in liveNotifications"
        :key="notification.id"
        :color="liveNotificationColor(notification.level)"
        class="live-notification-banner pa-3 px-4 d-flex align-center justify-space-between"
        dark
        rounded
        elevation="8"
      >
        <div class="d-flex align-center flex-grow-1 mr-3">
          <v-icon class="mr-3 flex-shrink-0" large>
            {{ liveNotificationIcon(notification.level) }}
          </v-icon>
          <span
            class="live-notification-message font-weight-medium"
            :style="notification.fontSize ? { fontSize: notification.fontSize } : null"
          >{{ notification.message }}</span>
        </div>
        <v-btn
          text
          class="flex-shrink-0"
          @click="$emit('dismiss-notification', notification.id)"
        >Dismiss</v-btn>
      </v-sheet>
    </div>

    <!-- Live stream trial scores overlay (full-screen, centered) -->
    <div
      v-if="liveTrialScores.show && liveMode"
      class="live-trial-scores-overlay"
      @click.self="$emit('hide-trial-scores')"
    >
      <TrialScoresPlot
        :scores="liveTrialScores.scores"
        :labels="liveTrialScores.labels"
        :title="liveTrialScores.title"
        :colors="liveTrialScores.colors"
      />
    </div>

    <!-- Live stream repetition counter (e.g. 3/10) -->
    <div
      v-if="liveRepetition.show && liveMode"
      class="live-repetition-counter"
      aria-live="polite"
    >
      {{ liveRepetitionDisplay }}
    </div>
  </div>
</template>

<script>
import TrialScoresPlot from '@/components/ui/TrialScoresPlot'

export default {
  name: 'LiveStreamOverlays',
  components: {
    TrialScoresPlot,
  },
  props: {
    liveMode: { type: Boolean, default: false },
    liveNotifications: { type: Array, default: () => [] },
    liveTrialScores: { type: Object, required: true },
    liveRepetition: { type: Object, required: true },
    liveRepetitionDisplay: { type: String, default: '' },
    liveNotificationColor: { type: Function, required: true },
    liveNotificationIcon: { type: Function, required: true },
  },
}
</script>
