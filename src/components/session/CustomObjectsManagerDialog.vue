<template>
  <v-dialog :value="value" @input="$emit('input', $event)" max-width="500">
    <v-card>
      <v-card-title>Custom 3D Objects</v-card-title>
      <v-card-text>
        <div v-if="customObjects.length === 0" class="text-center grey--text pa-4">
          No custom objects loaded
        </div>
        <v-list dense v-else>
          <v-list-item v-for="obj in customObjects" :key="obj.id">
            <v-list-item-content>
              <v-list-item-title>{{ obj.name }}</v-list-item-title>
              <v-list-item-subtitle>
                Position: ({{ obj.position.x }}, {{ obj.position.y }}, {{ obj.position.z }})
                | Scale: {{ obj.scale }}
              </v-list-item-subtitle>
            </v-list-item-content>
            <v-list-item-action>
              <div class="d-flex">
                <v-btn
                  icon
                  small
                  @click="$emit('toggle-visibility', obj.id)"
                  class="mr-1"
                >
                  <v-icon small :color="isObjectVisible(obj.id) ? 'white' : 'grey'">
                    {{ isObjectVisible(obj.id) ? 'mdi-eye' : 'mdi-eye-off' }}
                  </v-icon>
                </v-btn>
                <v-btn
                  icon
                  small
                  @click="$emit('remove', obj.id)"
                  color="error"
                >
                  <v-icon small>mdi-delete</v-icon>
                </v-btn>
              </div>
            </v-list-item-action>
          </v-list-item>
        </v-list>
      </v-card-text>
      <v-card-actions>
        <v-spacer></v-spacer>
        <v-btn text @click="$emit('input', false)">Close</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script>
export default {
  name: 'CustomObjectsManagerDialog',
  props: {
    value: { type: Boolean, default: false },
    customObjects: { type: Array, default: () => [] },
    isObjectVisible: { type: Function, required: true },
  },
}
</script>
