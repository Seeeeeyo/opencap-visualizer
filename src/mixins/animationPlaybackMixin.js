import * as THREE from 'three'

export default {
  methods: {
    animate() {
        const keepLoopAlive = !this.isHeadlessFastMode || this.playing || this.isRecording || this.liveMode;
        if (!keepLoopAlive) {
          this.animateLoopStarted = false;
          return;
        }

        if (!this.animateLoopStarted) {
          this.animateLoopStarted = true;
        }
        // Always schedule the next frame first
        requestAnimationFrame(this.animate);

        if (!this.isHeadlessFastMode) {
          this.updateVideoPlaneTransform();
        }

        // In live streaming mode, don't advance frames based on our own clock.
        // Instead, render toward the newest streamed pose on every display frame.
        if (this.liveMode) {
          if (!this.isHeadlessFastMode) {
            this.updateVideoPlaneTransform();
          }
          if (
            this.playing &&
            this.liveVisualInterpolation &&
            Array.isArray(this.frames) &&
            this.frames.length >= 2 &&
            this.livePrevKeyframeArrivalPerf != null
          ) {
            this.updateLiveInterpolatedMeshes();
            if (this.liveBodyStyleDirty) {
              this.applyLiveBodyStyle();
            }
          }
          if (this.playing) {
            this.updateLiveSmplSequences();
            this.updateLiveMhrSequences();
            this.updateLiveTargetTransform();
          }
          if (this.followSubject) {
            this.updateFollowCamera(this.frame);
          }
          if (this.renderer && this.scene && this.camera) {
            this.renderer.render(this.scene, this.camera);
          }
          if (!this.isHeadlessFastMode) {
            this.drawProjectedSkeleton();
          }
          return;
        }

        // If not playing, just render the current state and exit
        if (!this.playing) {
          // Optionally log pause state
          // console.log('[animate] Paused. Rendering static frame.');
          if (this.renderer && this.scene && this.camera) {
            this.renderer.render(this.scene, this.camera);
          }
          return;
        }
  
        // --- If playing, continue below ---
        // console.log(`[animate] Playing. Frame: ${this.frame}`);
  
        // Calculate time since last frame
        const currentTime = performance.now();
        let deltaTime = (currentTime - this.lastFrameTime) / 1000; // Convert to seconds
        if (!Number.isFinite(deltaTime) || deltaTime < 0) {
          deltaTime = 0;
        }
        const MAX_FRAME_DELTA = 0.1;
        const clampedDelta = Math.min(deltaTime, MAX_FRAME_DELTA);
        this.lastFrameTime = currentTime;
        const effectiveFrameRate = Number.isFinite(this.frameRate) && this.frameRate > 0 ? this.frameRate : 60;
        const effectiveSpeed = Number.isFinite(this.playSpeed) && this.playSpeed > 0 ? this.playSpeed : 1;

        // Check if we have markers or animations to animate
        // Refined check for clarity: Checks if any animation is playable OR if markers exist
        const hasAnimatedContent = this.animations.some(a => a.playable !== false) ||
                                 this.smplSequences.some(seq => seq.playable !== false) ||
                                 (this.markerSpheres.length > 0) ||
                                 (Object.keys(this.markersDatasets).length > 0);

        // Note: Debug removed - animation loop should now work for shared visualizations

        let advancedFrame = false;
        if (hasAnimatedContent) {
            this.frameAccumulator += clampedDelta * effectiveFrameRate * effectiveSpeed;
            let framesToAdvance = Math.floor(this.frameAccumulator);
            if (framesToAdvance > 0) {
                const MAX_ADVANCE_PER_TICK = 12;
                if (framesToAdvance > MAX_ADVANCE_PER_TICK) {
                    framesToAdvance = MAX_ADVANCE_PER_TICK;
                }
                this.frameAccumulator -= framesToAdvance;
                const prevFrame = this.frame;
                let nextFrame = this.frame + framesToAdvance;
                let loopNeedsReset = false;

                // Check for loop completion *only* if recording AND loopCount is finite
                if (this.isRecording && this.loopCount !== Infinity && nextFrame >= this.frames.length) {
                    console.log(`Animate: Loop end detected. Loop ${this.currentLoop}/${this.loopCount}. Frame ${this.frame} -> ${nextFrame}`);
                    if (this.currentLoop < this.loopCount) {
                        this.currentLoop++;
                        console.log(`Animate: Starting loop ${this.currentLoop}.`);
                        // Reset frame to 0 for the new loop start
                        nextFrame = 0;
                        loopNeedsReset = true;
                    } else {
                        console.log('Animate: All loops completed. Stopping recording.');
                        // Set frame to the last frame before stopping
                        this.frame = this.frames.length - 1;
                        this.updateDisplayedTime();
                        this.animateOneFrame(); // Render the final frame
                        this.stopRecording();
                        // Stop playing state is handled by stopRecording
                        return; // Exit this specific animate cycle
                    }
                } else if (nextFrame >= this.frames.length) {
                    // If not recording OR loopCount is Infinite, check playback looping
                    if (this.isLooping) {
                      // Loop back normally using modulo
                      nextFrame = nextFrame % this.frames.length;
  
                    // When looping, also reset video to beginning if present
                    if (this.videoFile && this.$refs.videoPreview) {
                      try {
                        console.log('[animate] Looping animation, resetting video to beginning');
                        this.$refs.videoPreview.currentTime = 0;
  
                        // Ensure video keeps playing if it was previously playing
                        if (this.playing && this.$refs.videoPreview.paused) {
                          const playPromise = this.$refs.videoPreview.play();
                          if (playPromise !== undefined) {
                            playPromise.catch(error => {
                              console.log('Video playback error on loop:', error);
                            });
                          }
                        }
                      } catch (error) {
                        console.log('Video reset error on loop:', error);
                      }
                    }
                    } else {
                      // If not looping, stop at the last frame
                      nextFrame = this.frames.length - 1;
                      this.playing = false; // Stop playback
                      console.log('[animate] Reached end and not looping. Setting playing=false.');
                    }
                }
                // If nextFrame < this.frames.length, it's a normal advance.

                // Update the frame *before* updating time and rendering
                this.frame = nextFrame;

                // Snap follow camera on loop wrap-around so it doesn't drift across the scene
                if (this.followSubject && nextFrame < prevFrame) {
                  this.syncFollowCameraOnJump(nextFrame);
                }

                // Update displayed time
                this.updateDisplayedTime();

                // Render the current frame *after* state update
                this.animateOneFrame();

                // If a loop was just completed and we are starting the next one
                if (loopNeedsReset) {
                    // Ensure onNavigate syncs things like video if needed
                    this.onNavigate(this.frame);
                }
  
                // After advancing and rendering, if playing is now false (e.g., reached end), exit loop
                if (!this.playing) {
                    console.log('[animate] Exiting loop after reaching end.');
                    return;
                }
                advancedFrame = true;
            }
        }
        // Render even if not enough time has passed to advance the frame, but still playing
        // This ensures smoother rendering, especially at high frame rates or low play speeds
        if (this.playing && !advancedFrame) {
             if (this.renderer && this.scene && this.camera) {
                // Re-render the *current* frame without advancing
                // We could call animateOneFrame here, but that might be redundant if marker/model updates are heavy.
                // A simple render might suffice.
                this.renderer.render(this.scene, this.camera);
             }
        }
      },
      animateOneFrame() {
        const isHeadlessFast = this.isHeadlessFastMode;
        let cframe = this.frame;
  
        if (cframe < this.frames.length) {
          // Update each animation
          this.animations.forEach((animation, animIndex) => {
            // Skip animation updates if not playable, but still keep visible
            if (!animation.playable) return;
  
            let json = animation.data;
            const speedMultiplier = animation.speedMultiplier || 1.0;
            // Calculate the frame index for this animation based on speed multiplier
            const animFrame = speedMultiplier !== 1.0 
              ? Math.floor(cframe * speedMultiplier) % this.frames.length
              : cframe;
            for (let body in json.bodies) {
              json.bodies[body].attachedGeometries.forEach((geom) => {
                const meshKey = `anim${animIndex}_${body}${geom}`;
                if (this.meshes[meshKey]) {
                  // Check if translation data exists for this frame
                  if (!json.bodies[body].translation || !json.bodies[body].translation[animFrame]) {
                    console.error(`[animateOneFrame] Missing translation data for body ${body} frame ${animFrame}`);
                    return; // Skip this geometry
                  }
  
                  // Get base position from animation data
                  const basePosition = new THREE.Vector3(
                    json.bodies[body].translation[animFrame][0],
                    json.bodies[body].translation[animFrame][1],
                    json.bodies[body].translation[animFrame][2]
                  );
  
                  // Apply animation rotation if it exists
                  let finalPosition = basePosition.clone();
                  if (animation.rotation) {
                    const animQuaternion = new THREE.Quaternion().setFromEuler(animation.rotation);
                    finalPosition.applyQuaternion(animQuaternion);
                  }
  
                  // Add animation offset after rotation
                  finalPosition.add(animation.offset);
  
                  // Set final position
                  this.meshes[meshKey].position.copy(finalPosition);
  
                  // Check if rotation data exists for this frame
                  if (!json.bodies[body].rotation || !json.bodies[body].rotation[animFrame]) {
                    console.error(`[animateOneFrame] Missing rotation data for body ${body} frame ${animFrame}`);
                    return; // Skip this geometry
                  }
  
                  // Get base rotation
                  var baseEuler = new THREE.Euler(
                    json.bodies[body].rotation[animFrame][0],
                    json.bodies[body].rotation[animFrame][1],
                    json.bodies[body].rotation[animFrame][2]
                  );
                  
                  // Apply animation rotation if it exists
                  if (animation.rotation) {
                    const baseQuaternion = new THREE.Quaternion().setFromEuler(baseEuler);
                    const animQuaternion = new THREE.Quaternion().setFromEuler(animation.rotation);
                    const finalQuaternion = animQuaternion.multiply(baseQuaternion);
                    this.meshes[meshKey].quaternion.copy(finalQuaternion);
                  } else {
                    this.meshes[meshKey].quaternion.setFromEuler(baseEuler);
                  }
  
                  // Handle timelapse if enabled
                  if (this.timelapseMode && this.playing && animFrame % this.timelapseInterval === 0) {
                    const scale = new THREE.Vector3(
                      json.bodies[body].scaleFactors[0],
                      json.bodies[body].scaleFactors[1],
                      json.bodies[body].scaleFactors[2]
                    );
                    this.createTimelapseMesh(
                      animIndex,
                      body,
                      geom,
                      finalPosition.clone(),
                      this.meshes[meshKey].quaternion.clone(),
                      scale
                    );
                  }
                }
              });
            }
          });

          if (this.liveBodyStyleDirty) {
            this.applyLiveBodyStyle();
          }

          // Update SMPL sequences
          this.smplSequences.forEach((sequence) => {
            if (!sequence.mesh) return;
            const maxFrame = Math.max(sequence.frameCount - 1, 0);
            const speedMultiplier = sequence.speedMultiplier || 1.0;
            
            // Calculate the frame based on speed multiplier
            let scaledFrame = cframe;
            if (speedMultiplier !== 1.0 && sequence.playable !== false) {
              scaledFrame = Math.floor(cframe * speedMultiplier) % (maxFrame + 1);
            }
            
            const desiredFrame = sequence.playable !== false
              ? Math.min(scaledFrame, maxFrame)
              : (sequence.lastRenderedFrame >= 0 ? sequence.lastRenderedFrame : Math.min(scaledFrame, maxFrame));
            const forceUpdate = sequence.playable === false && sequence.lastRenderedFrame < 0;
            this.updateSmplSequenceFrame(sequence, desiredFrame, forceUpdate);
          });

          if (this.followSubject) {
            this.updateFollowCamera(cframe);
          }
  
          // Render the scene (moved before marker update)
          if (!isHeadlessFast && this.renderer && this.scene && this.camera) {
            this.updateVideoPlaneTransform();
            this.renderer.render(this.scene, this.camera);
            if (this.liveMode) this.recordLiveFrameRendered();
          }
  
          // Handle markers separately based on markersPlayable flag
          // Update marker positions if markers are loaded
          if (this.markerSpheres.length > 0 && this.showMarkers) {
            this.updateMarkerPositions();
          }
  
          // Update force arrows
          if (Object.keys(this.forcesDatasets).length > 0 && this.showForces) {
            this.updateForceArrows(cframe);
          }

          if (this.liveMode) {
            this.updateLiveTargetTransform();
          }

          // Render the scene again after force updates
          if (this.renderer && this.scene && this.camera) {
            this.updateVideoPlaneTransform();
            this.renderer.render(this.scene, this.camera);
          }
        } else {
            // If frame is out of bounds, still render the scene
            if (this.renderer && this.scene && this.camera) {
              this.updateVideoPlaneTransform();
              this.renderer.render(this.scene, this.camera);
            }
        }
  
        // Update real-time plot if enabled
        if (!isHeadlessFast && this.showPlottingDialog && this.plotUpdatesEnabled) {
          this.updatePlotInRealTime();
        }
        if (!isHeadlessFast) {
          this.drawProjectedSkeleton();
        }
      },

      updateLiveInterpolatedMeshes() {
        const firstIdx = Object.values(this.liveAnimationIndices)[0];
        if (firstIdx === undefined) return;

        const masterAnim = this.animations[firstIdx];
        if (!masterAnim || !masterAnim.data || !masterAnim.data.time) return;
        const L = masterAnim.data.time.length;
        if (L < 1) return;

        const now = performance.now();
        const observedIntervalMs = (
          this.livePrevKeyframeArrivalPerf != null &&
          this.liveLastKeyframeArrivalPerf != null
        )
          ? Math.max(1, this.liveLastKeyframeArrivalPerf - this.livePrevKeyframeArrivalPerf)
          : null;
        const deltaMs = this.liveLastVisualUpdatePerf != null
          ? Math.max(0, now - this.liveLastVisualUpdatePerf)
          : null;
        this.liveLastVisualUpdatePerf = now;

        const shouldSmooth =
          observedIntervalMs != null &&
          deltaMs != null &&
          deltaMs > 0 &&
          L >= 2;
        const smoothingTauMs = shouldSmooth
          ? Math.max(8, observedIntervalMs * 0.35)
          : 0;
        const alpha = shouldSmooth
          ? Math.min(1, 1 - Math.exp(-deltaMs / smoothingTauMs))
          : 1;
        // Predict no more than half one observed frame beyond the latest pose.
        // This fills part of the 20-30 Hz packet gap without introducing a
        // delayed interpolation buffer. The next real packet stays authoritative.
        const predictionRatio = shouldSmooth
          ? Math.min(
              0.5,
              Math.max(0, (now - this.liveLastKeyframeArrivalPerf) / observedIntervalMs)
            )
          : 0;

        const targetPosition = new THREE.Vector3();
        const previousPosition = new THREE.Vector3();
        const predictionDelta = new THREE.Vector3();
        const targetQuaternion = new THREE.Quaternion();
        const previousQuaternion = new THREE.Quaternion();
        const latestQuaternion = new THREE.Quaternion();
        const baseQuaternion = new THREE.Quaternion();
        const animQuaternion = new THREE.Quaternion();

        Object.values(this.liveAnimationIndices).forEach((animIndex) => {
          const animation = this.animations[animIndex];
          if (!animation || animation.playable === false) return;
          const json = animation.data;
          const len = json.time ? json.time.length : 0;
          if (len < 1) return;
          const a1 = len - 1;
          const a0 = Math.max(0, a1 - 1);

          for (const body in json.bodies) {
            json.bodies[body].attachedGeometries.forEach((geom) => {
              const meshKey = `anim${animIndex}_${body}${geom}`;
              const mesh = this.meshes[meshKey];
              if (!mesh) return;

              const tr = json.bodies[body].translation;
              const rot = json.bodies[body].rotation;
              if (!tr || !rot || !tr[a1] || !rot[a1]) return;

              targetPosition.set(
                tr[a1][0],
                tr[a1][1],
                tr[a1][2]
              );
              if (predictionRatio > 0 && tr[a0]) {
                previousPosition.set(tr[a0][0], tr[a0][1], tr[a0][2]);
                targetPosition.addScaledVector(
                  predictionDelta.copy(targetPosition).sub(previousPosition),
                  predictionRatio
                );
              }
              if (animation.rotation) {
                animQuaternion.setFromEuler(animation.rotation);
                targetPosition.applyQuaternion(animQuaternion);
              }
              targetPosition.add(animation.offset);

              const latestEuler = new THREE.Euler(
                rot[a1][0],
                rot[a1][1],
                rot[a1][2]
              );
              latestQuaternion.setFromEuler(latestEuler);
              baseQuaternion.copy(latestQuaternion);
              if (predictionRatio > 0 && rot[a0]) {
                previousQuaternion.setFromEuler(
                  new THREE.Euler(rot[a0][0], rot[a0][1], rot[a0][2])
                );
                baseQuaternion.copy(previousQuaternion).slerp(
                  latestQuaternion,
                  1 + predictionRatio
                );
              }

              if (animation.rotation) {
                animQuaternion.setFromEuler(animation.rotation);
                targetQuaternion.copy(animQuaternion).multiply(baseQuaternion);
              } else {
                targetQuaternion.copy(baseQuaternion);
              }

              if (alpha >= 1) {
                mesh.position.copy(targetPosition);
                mesh.quaternion.copy(targetQuaternion);
              } else {
                mesh.position.lerp(targetPosition, alpha);
                mesh.quaternion.slerp(targetQuaternion, alpha);
              }
            });
          }
        });
        this.updateLiveTargetTransform();
      },

      togglePlay(value) {
        // Determine the new playing state
        const newPlayingState = value !== undefined ? value : !this.playing;
  
        // Log the intended change
        console.log(`[togglePlay] Attempting to set playing state to: ${newPlayingState}`);
  
        // Special handling for pause during recording if needed (currently just pauses)
        if (!newPlayingState && this.isRecording) {
             console.log('[togglePlay] Pause requested during recording. Stopping visual playback.');
             // Note: Recording continues until explicitly stopped by stopRecording()
        }
  
        // Set the playing state
        this.playing = newPlayingState;
        console.log(`[togglePlay] Actual playing state set to: ${this.playing}`);

        if (this.playing) {
          if (!this.animateLoopStarted) {
            this.animate();
          }
          if (this.liveMode) {
            // In live mode, jump to the latest streamed frame when resuming (use first subject as master)
            const firstLiveIdx = Object.values(this.liveAnimationIndices)[0];
            if (firstLiveIdx !== undefined) {
              const anim = this.animations[firstLiveIdx];
              if (anim && Array.isArray(anim.data.time) && anim.data.time.length > 0) {
                this.frames = anim.data.time;
                this.frame = this.frames.length - 1;
                this.updateDisplayedTime();
              }
            }
            // Render the current frame without resetting internal timing (handled by streamer)
            if (
              this.liveVisualInterpolation &&
              Array.isArray(this.frames) &&
              this.frames.length >= 2 &&
              this.livePrevKeyframeArrivalPerf != null
            ) {
              this.updateLiveInterpolatedMeshes();
              if (this.liveBodyStyleDirty) {
                this.applyLiveBodyStyle();
              }
            } else {
              this.animateOneFrame();
            }
          } else {
            // Normal playback: reset timing references when starting
            this.lastFrameTime = performance.now();
            this.frameAccumulator = 0;
            this.updateDisplayedTime();
            // Make sure first frame gets displayed immediately if starting from pause
            this.animateOneFrame();
          }
        }
        // No specific 'else' action needed here for pause, the animate loop handles it.
  
        // Video sync logic
        if (this.videoFile && this.$refs.videoPreview) {
          try {
            // Set video playback rate to match current playSpeed
            if (typeof this.$refs.videoPreview.playbackRate !== 'undefined') {
              this.$refs.videoPreview.playbackRate = this.playSpeed;
            }
            
            if (this.playing) {
              const playPromise = this.$refs.videoPreview.play();
              if (playPromise !== undefined) {
                playPromise.catch(error => {
                  console.log('Video playback error:', error);
                  // Don't throw the error, just log it
                });
              }
            } else {
              this.$refs.videoPreview.pause();
            }
          } catch (error) {
            console.log('Video control error:', error);
          }
        }
  
        // Send play/pause state to parent window if running in an iframe
        if (window.parent && window.parent !== window) {
          try {
            window.parent.postMessage({ type: 'playbackState', isPlaying: this.playing }, '*');
          } catch (error) {
            console.error('Error sending message to parent:', error);
          }
        }
      },
      onNavigate(frame) {
        // Update frame and time
        const framesLength = Array.isArray(this.frames) ? this.frames.length : 0;
        if (framesLength > 0) {
          const clamped = Math.min(Math.max(Math.round(frame), 0), framesLength - 1);
          this.frame = clamped;
          this.updateDisplayedTime(clamped);
        } else {
          this.frame = Math.max(Math.round(frame), 0);
          this.updateDisplayedTime(this.frame);
        }
        this.frameAccumulator = 0;

        if (this.followSubject) {
          this.syncFollowCameraOnJump(this.frame);
        }

        // Render the frame without advancing
        this.animateOneFrame();

        // Sync video playback position with proper error handling
        if (this.videoFile && this.$refs.videoPreview) {
          try {
          // Temporarily remove the timeupdate listener to prevent feedback loops
          const videoElement = this.$refs.videoPreview;
          const originalHandler = videoElement.ontimeupdate;
          videoElement.ontimeupdate = null;
  
          // Set the video time directly from the animation time when available
          if (this.frames[frame] !== undefined) {
            // Use the actual time value from the animation data if available
            videoElement.currentTime = parseFloat(this.frames[frame]);
          } else {
            // Fall back to calculating based on frame position
            const totalFrames = this.frames.length - 1;
            const videoTimePosition = (frame / totalFrames) * this.videoDuration;
            videoElement.currentTime = videoTimePosition;
          }
  
          // Restore the timeupdate handler after a short delay
          setTimeout(() => {
            videoElement.ontimeupdate = originalHandler;
          }, 100);
          } catch (error) {
            console.log('Video sync error:', error);
          }
        }
      },
    syncVideoToFrame(frame, forceSync = false) {
      // Sync video playback position to match the given frame
      if (this.videoFile && this.$refs.videoPreview) {
        try {
          const videoElement = this.$refs.videoPreview;
          
          // Set the video time directly from the animation time when available
          if (this.frames[frame] !== undefined) {
            // Use the actual time value from the animation data if available
            videoElement.currentTime = parseFloat(this.frames[frame]);
          } else if (this.videoDuration > 0 && this.frames.length > 0) {
            // Fall back to calculating based on frame position
            const totalFrames = this.frames.length - 1;
            const videoTimePosition = (frame / totalFrames) * this.videoDuration;
            videoElement.currentTime = videoTimePosition;
          }
          } catch (error) {
            console.log('Video sync error:', error);
          }
        }
      },
    getFileName(animation) {
        // Extract filename from the URL used to load the animation
        return animation.fileName || 'Animation'
    },
    updateOffset(animationIndex, axis, value) {
        // Get the animation
        const animation = this.animations[animationIndex];
        if (!animation) return;
  
        // Update the offset value
        animation.offset[axis] = Number(value);
  
        // Update all meshes for this animation
        Object.keys(this.meshes).forEach(key => {
            if (key.startsWith(`anim${animationIndex}_`)) {
                const mesh = this.meshes[key];
                const body = key.split('_')[1].split('.')[0]; // Extract body name from key
  
                // Get current frame's base position
                if (animation.data.bodies[body] &&
                    animation.data.bodies[body].translation &&
                    animation.data.bodies[body].translation[this.frame]) {
  
                    const basePosition = new THREE.Vector3(
                        animation.data.bodies[body].translation[this.frame][0],
                        animation.data.bodies[body].translation[this.frame][1],
                        animation.data.bodies[body].translation[this.frame][2]
                    );
  
                    // Apply the offset to the base position
                    mesh.position.copy(basePosition).add(animation.offset);
                }
            }
        });
  
        // Render the scene with updated positions
        if (this.renderer) {
            this.renderer.render(this.scene, this.camera);
            this.animateOneFrame();
        }
    },
    debouncedUpdateOffset(animationIndex, axis, value) {
        // Clear any existing timer for this combination
        const timerKey = `${animationIndex}_${axis}`;
        if (this.offsetUpdateTimers[timerKey]) {
            clearTimeout(this.offsetUpdateTimers[timerKey]);
        }
  
        // Set a new timer to update after 150ms of no changes
        this.offsetUpdateTimers[timerKey] = setTimeout(() => {
            this.updateOffset(animationIndex, axis, value);
            delete this.offsetUpdateTimers[timerKey];
        }, 150);
    },
  
    updateAnimationRotation(animationIndex, axis, value) {
        // Get the animation
        const animation = this.animations[animationIndex];
        if (!animation) return;
  
        // Initialize rotation if it doesn't exist
        if (!animation.rotation) {
            this.$set(animation, 'rotation', new THREE.Euler(0, 0, 0, 'XYZ'));
        }
  
        // Convert degrees to radians
        const radians = THREE.Math.degToRad(Number(value));
        
        // Update the rotation value
        animation.rotation[axis] = radians;
  
        // Update all meshes for this animation
        Object.keys(this.meshes).forEach(key => {
            if (key.startsWith(`anim${animationIndex}_`)) {
                const mesh = this.meshes[key];
                const body = key.split('_')[1].split('.')[0]; // Extract body name from key
  
                // Get current frame's base position and rotation
                if (animation.data.bodies[body] &&
                    animation.data.bodies[body].translation &&
                    animation.data.bodies[body].translation[this.frame] &&
                    animation.data.bodies[body].rotation &&
                    animation.data.bodies[body].rotation[this.frame]) {
  
                    // Get base position and rotation
                    const basePosition = new THREE.Vector3(
                        animation.data.bodies[body].translation[this.frame][0],
                        animation.data.bodies[body].translation[this.frame][1],
                        animation.data.bodies[body].translation[this.frame][2]
                    );
  
                    const baseRotation = new THREE.Euler(
                        animation.data.bodies[body].rotation[this.frame][0],
                        animation.data.bodies[body].rotation[this.frame][1],
                        animation.data.bodies[body].rotation[this.frame][2],
                        'XYZ'
                    );
  
                    // Apply animation rotation first, then translate
                    // Create a quaternion from the animation rotation
                    const animQuaternion = new THREE.Quaternion().setFromEuler(animation.rotation);
                    
                    // Rotate the position around origin
                    const rotatedPosition = basePosition.clone().applyQuaternion(animQuaternion);
                    
                    // Add the offset after rotation
                    rotatedPosition.add(animation.offset);
                    
                    // Set the mesh position
                    mesh.position.copy(rotatedPosition);
  
                    // Combine rotations: base rotation + animation rotation
                    const baseQuaternion = new THREE.Quaternion().setFromEuler(baseRotation);
                    const finalQuaternion = animQuaternion.multiply(baseQuaternion);
                    mesh.quaternion.copy(finalQuaternion);
                }
            }
        });
  
        // Update text sprites for this animation
        const textSprite = this.textSprites[`text_${animationIndex}`];
        if (textSprite) {
            // For text sprite, just apply the offset and rotation to its position
            const spriteBasePos = animation.offset.clone();
            spriteBasePos.y += 2; // Position above the model
            
            // Rotate the sprite position
            const animQuaternion = new THREE.Quaternion().setFromEuler(animation.rotation);
            spriteBasePos.applyQuaternion(animQuaternion);
            
            textSprite.position.copy(spriteBasePos);
        }
  
        // Render the scene with updated rotations
        if (this.renderer) {
            this.renderer.render(this.scene, this.camera);
            this.animateOneFrame();
        }
    },
  
    debouncedUpdateAnimationRotation(animationIndex, axis, value) {
        // Clear any existing timer for this combination
        const timerKey = `${animationIndex}_${axis}`;
        if (this.rotationUpdateTimers[timerKey]) {
            clearTimeout(this.rotationUpdateTimers[timerKey]);
        }
  
        // Set a new timer to update after 150ms of no changes
        this.rotationUpdateTimers[timerKey] = setTimeout(() => {
            this.updateAnimationRotation(animationIndex, axis, value);
            delete this.rotationUpdateTimers[timerKey];
        }, 150);
    },
  
    openRotationDialog(index) {
        this.$set(this.rotationDialogs, index, true);
    },
  
    resetAnimationRotation(index) {
        const animation = this.animations[index];
        if (!animation) return;
  
        // Reset rotation to zero
        if (animation.rotation) {
            animation.rotation.set(0, 0, 0);
        }
  
        // Update all three axes
        this.updateAnimationRotation(index, 'x', 0);
        this.updateAnimationRotation(index, 'y', 0);
        this.updateAnimationRotation(index, 'z', 0);
    },
  
    calculateFrameRate(timeArray) {
        if (timeArray.length < 2) return 60; // Default to 60 if not enough data
  
        // Calculate total duration
        const totalTime = timeArray[timeArray.length - 1] - timeArray[0];
  
        // For more accurate frame rate calculation, we need to analyze the time step distribution
        // This handles cases where time steps are not uniform
        const timeSteps = [];
        for (let i = 1; i < timeArray.length; i++) {
            const step = timeArray[i] - timeArray[i-1];
            if (step > 0) {  // Ignore zero or negative steps
                timeSteps.push(step);
            }
        }
  
        // Sort time steps to find the most common ones (mode)
        timeSteps.sort((a, b) => a - b);
  
        // Find the median time step for more stability
        const medianTimeStep = timeSteps[Math.floor(timeSteps.length / 2)];
  
        // Use frames per total duration as a fallback
        const averageFrameRate = (timeArray.length - 1) / totalTime;
  
        // Use the median-based frame rate if it's reasonable, otherwise use the average
        const medianFrameRate = medianTimeStep > 0 ? 1 / medianTimeStep : averageFrameRate;
  
        // Determine the final frame rate - prefer median for stability unless it's very different
        const finalFrameRate = Math.abs(medianFrameRate - averageFrameRate) < 10 ?
            medianFrameRate : averageFrameRate;
  
        // Round and constrain to reasonable values
        const calculatedFps = Math.round(finalFrameRate);
  
        // Log the calculated frame rate for debugging
        console.log(`Frame rate calculation: Median=${medianFrameRate.toFixed(2)}, Average=${averageFrameRate.toFixed(2)}, Final=${calculatedFps}`);
  
        // Ensure we have a reasonable fps value (between 24 and 120)
        // Most mocap systems operate between 30-120 fps
        return Math.min(Math.max(calculatedFps, 24), 120);
    },
  
    onChangeTime(time) {
        const numericTime = Number(time);
        if (!Number.isFinite(numericTime)) {
          return;
        }
        if (Number.isFinite(this.frameRate) && this.frameRate > 0) {
          const framesLength = Array.isArray(this.frames) ? this.frames.length : 0;
          const targetFrame = Math.round(numericTime * this.frameRate);
          if (framesLength > 0) {
            this.frame = Math.min(Math.max(targetFrame, 0), framesLength - 1);
          } else {
            this.frame = Math.max(targetFrame, 0);
          }
        } else {
          this.frame = Math.max(Math.round(numericTime * 60), 0);
        }
        this.frameAccumulator = 0;
        this.updateDisplayedTime();
        this.animateOneFrame();
    },
    syncAllAnimations() {
        if (this.animations.length <= 1 && !this.markerTimeData) return;

        // Find the latest start time and earliest end time across all animations and markers
        let latestStart = -Infinity;
        let earliestEnd = Infinity;
        let smallestTimeStep = Infinity;
  
        // First pass: find time boundaries and smallest time step from animations
        this.animations.forEach(animation => {
            const startTime = animation.data.time[0];
            const endTime = animation.data.time[animation.data.time.length - 1];
            latestStart = Math.max(latestStart, startTime);
            earliestEnd = Math.min(earliestEnd, endTime);
  
            // Find smallest time step
            for (let i = 1; i < animation.data.time.length; i++) {
                const timeStep = animation.data.time[i] - animation.data.time[i-1];
                smallestTimeStep = Math.min(smallestTimeStep, timeStep);
            }
        });
  
        // Also consider marker time data if available
        if (this.markerTimeData && this.markerTimeData.times.length > 0) {
            const markerTimes = this.markerTimeData.times;
            const markerStartTime = markerTimes[0];
            const markerEndTime = markerTimes[markerTimes.length - 1];
  
            latestStart = Math.max(latestStart, markerStartTime);
            earliestEnd = Math.min(earliestEnd, markerEndTime);
  
            // Find smallest time step in marker data
            for (let i = 1; i < markerTimes.length; i++) {
                const timeStep = markerTimes[i] - markerTimes[i-1];
                if (timeStep > 0) {
                    smallestTimeStep = Math.min(smallestTimeStep, timeStep);
                }
            }
        }
  
        // Create a common time array with consistent step size
        const commonTimeArray = [];
        const totalDuration = earliestEnd - latestStart;
        // Calculate a fixed frame rate based on the time array
        const frameRate = this.calculateFrameRate([latestStart, earliestEnd]);
        // Use exact step size for consistent timing
        const timeStep = 1 / frameRate;
  
        // Create evenly spaced time points
        let currentTime = latestStart;
        while (currentTime <= earliestEnd) {
            commonTimeArray.push(currentTime);
            currentTime += timeStep;
        }
  
        // Sync each animation to the common time array
        this.animations.forEach((animation, index) => {
            const newData = {
                ...animation.data,
                time: commonTimeArray,
                bodies: {}
            };
  
            // For each body in the animation
            for (let body in animation.data.bodies) {
                newData.bodies[body] = {
                    ...animation.data.bodies[body],
                    translation: [],
                    rotation: []
                };
  
                // For each frame in the common time array
                commonTimeArray.forEach(time => {
                    // Find the closest original frame
                    const originalIndex = this.findClosestTimeIndex(animation.data.time, time);
  
                    newData.bodies[body].translation.push([...animation.data.bodies[body].translation[originalIndex]]);
                    newData.bodies[body].rotation.push([...animation.data.bodies[body].rotation[originalIndex]]);
                });
            }
  
            // Update the animation data
            this.animations[index].data = newData;
        });
  
        // Sync marker data if available
        if (this.markerTimeData && Object.keys(this.markers).length > 0) {
            this.syncMarkerDataToTimeline(this.markerTimeData.times);
        }
  
        // Update frames array to match the new common time array
        this.frames = commonTimeArray;
        this.frame = 0;
        if (this.frames.length > 0) {
            this.updateDisplayedTime(0);
        } else {
            this.time = '0.000';
        }
  
        // Update frame rate based on new time steps
        this.frameRate = this.calculateFrameRate(commonTimeArray);

        // Update the view
        this.animateOneFrame();
    },
    applySyncMode() {
      if (this.syncMode === 'time') {
        this.alignTimeBased();
      } else if (this.syncMode === 'frame') {
        this.alignByReferenceFrame(this.syncReferenceFrame);
      }
    },
    getPrimaryTimeArray() {
      if (this.animations.length > 0 && Array.isArray(this.animations[0].data?.time)) {
        return this.animations[0].data.time;
      }
      if (this.smplSequences.length > 0 && Array.isArray(this.smplSequences[0].time)) {
        return this.smplSequences[0].time;
      }
      return Array.isArray(this.frames) ? this.frames : [];
    },
    alignTimeBased() {
      const shiftByFirst = (timeArray) => {
        if (!Array.isArray(timeArray) || timeArray.length === 0) {
          return timeArray;
        }
        const start = Number(timeArray[0]);
        if (!Number.isFinite(start)) {
          return timeArray;
        }
        return timeArray.map(value => parseFloat((value - start).toFixed(6)));
      };

      this.animations.forEach(animation => {
        if (Array.isArray(animation.data?.time)) {
          animation.data.time = shiftByFirst(animation.data.time);
        }
      });

      this.smplSequences.forEach(sequence => {
        if (Array.isArray(sequence.time)) {
          sequence.time = shiftByFirst(sequence.time);
        }
      });

      const primaryTime = this.getPrimaryTimeArray();
      if (primaryTime.length > 0) {
        this.frames = [...primaryTime];
      }

      if (this.frames.length > 1) {
        this.frameRate = this.calculateFrameRate(this.frames);
      }
      this.frame = Math.min(this.frame, Math.max(this.frames.length - 1, 0));
      this.updateDisplayedTime();
      this.animateOneFrame();
      this.drawProjectedSkeleton();
      this.syncVideoToFrame(this.frame, true);
    },
    alignByReferenceFrame(referenceFrame) {
      if (!Array.isArray(this.frames) || this.frames.length === 0) {
        return;
      }
      const refFrame = Math.max(0, Math.min(this.maxFrameIndex, Math.round(referenceFrame)));
      const shiftByReference = (timeArray) => {
        if (!Array.isArray(timeArray) || timeArray.length === 0) {
          return timeArray;
        }
        const safeIndex = Math.min(refFrame, timeArray.length - 1);
        const anchor = Number(timeArray[safeIndex]);
        if (!Number.isFinite(anchor)) {
          return timeArray;
        }
        return timeArray.map(value => parseFloat((value - anchor).toFixed(6)));
      };

      this.animations.forEach(animation => {
        if (Array.isArray(animation.data?.time)) {
          animation.data.time = shiftByReference(animation.data.time);
        }
      });

      this.smplSequences.forEach(sequence => {
        if (Array.isArray(sequence.time)) {
          sequence.time = shiftByReference(sequence.time);
        }
      });

      this.frames = shiftByReference(this.frames);
      if (this.frames.length > 1) {
        this.frameRate = this.calculateFrameRate(this.frames);
      }
      this.frame = Math.min(Math.max(this.frame, 0), this.maxFrameIndex);
      this.updateDisplayedTime();
      this.animateOneFrame();
      this.drawProjectedSkeleton();
      this.syncVideoToFrame(this.frame, true);
    },
    findClosestTimeIndex(timeArray, target) {
        let left = 0;
        let right = timeArray.length - 1;
  
        while (left <= right) {
            const mid = Math.floor((left + right) / 2);
  
            if (timeArray[mid] === target) {
                return mid;
            }
  
            if (mid > 0 && timeArray[mid - 1] <= target && target < timeArray[mid]) {
                // Return the closest of the two indices
                return Math.abs(timeArray[mid - 1] - target) < Math.abs(timeArray[mid] - target)
                    ? mid - 1
                    : mid;
            }
  
            if (timeArray[mid] < target) {
                left = mid + 1;
            } else {
                right = mid - 1;
            }
        }
  
        return left;
    },
  },
}
