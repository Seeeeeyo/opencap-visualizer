import * as THREE from 'three'

export default {
  methods: {
    // Forces visualization methods
    openForcesDialog() {
      this.showForcesDialog = true;
    },
  
  
    // Get current force values for display in the sidebar
    getCurrentForceValues(animationIndex) {
      if (!this.forcesDatasets[animationIndex]) {
        return null;
      }
  
      const forcesData = this.forcesDatasets[animationIndex];
      
      // Handle standalone forces (no animation frames)
      let currentTime;
      if (!this.frames || this.frames.length === 0) {
        // For standalone forces, use the force data's own time array
        if (!forcesData.time || forcesData.time.length === 0) {
          return null;
        }
        // Use the first time value for standalone forces, or create a simple time progression
        const timeIndex = Math.min(this.frame || 0, forcesData.time.length - 1);
        currentTime = forcesData.time[timeIndex];
      } else {
        // For forces associated with animations, use the animation's time
        if (this.frame >= this.frames.length) {
          return null;
        }
        currentTime = parseFloat(this.frames[this.frame]);
      }
  
      // Find the closest time index in the forces data
      let closestIndex = 0;
      let minTimeDiff = Math.abs(forcesData.time[0] - currentTime);
  
      for (let i = 1; i < forcesData.time.length; i++) {
        const timeDiff = Math.abs(forcesData.time[i] - currentTime);
        if (timeDiff < minTimeDiff) {
          minTimeDiff = timeDiff;
          closestIndex = i;
        }
      }
  
      // Debug logging for time synchronization (commented out to reduce console spam)
      // if (this.frame === 0 || this.frame % 30 === 0) {
      //   console.log('Force time sync debug:', {
      //     currentTime,
      //     forceTimeRange: [forcesData.time[0], forcesData.time[forcesData.time.length - 1]],
      //     closestIndex,
      //     minTimeDiff,
      //     frame: this.frame
      //   });
      // }
  
      // Extract force values for the current frame
      const result = {};
  
      // Check for right foot forces (try both mapped and original column names)
      const rightForceX = forcesData.data.R_ground_force_vx || forcesData.data.ground_force_right_vx;
      const rightForceY = forcesData.data.R_ground_force_vy || forcesData.data.ground_force_right_vy;
      const rightForceZ = forcesData.data.R_ground_force_vz || forcesData.data.ground_force_right_vz;
  
      // Debug logging for force data access (commented out to reduce console spam)
      // if (this.frame === 0 || this.frame % 30 === 0) {
      //   console.log('Force data access debug:', {
      //     animationIndex,
      //     hasR_ground_force_vx: !!forcesData.data.R_ground_force_vx,
      //     hasGround_force_right_vx: !!forcesData.data.ground_force_right_vx,
      //     rightForceX: !!rightForceX,
      //     rightForceY: !!rightForceY,
      //     rightForceZ: !!rightForceZ,
      //     availableKeys: Object.keys(forcesData.data).filter(key => key.includes('force'))
      //   });
      // }
  
      if (rightForceX && rightForceY && rightForceZ) {
        const fx = rightForceX[closestIndex] || 0;
        const fy = rightForceY[closestIndex] || 0;
        const fz = rightForceZ[closestIndex] || 0;
        const magnitude = Math.sqrt(fx * fx + fy * fy + fz * fz);
  
        result.R = { fx, fy, fz, magnitude };
      }
  
      // Check for left foot forces (try both mapped and original column names)
      const leftForceX = forcesData.data.L_ground_force_vx || forcesData.data.ground_force_left_vx;
      const leftForceY = forcesData.data.L_ground_force_vy || forcesData.data.ground_force_left_vy;
      const leftForceZ = forcesData.data.L_ground_force_vz || forcesData.data.ground_force_left_vz;
  
      if (leftForceX && leftForceY && leftForceZ) {
        const fx = leftForceX[closestIndex] || 0;
        const fy = leftForceY[closestIndex] || 0;
        const fz = leftForceZ[closestIndex] || 0;
        const magnitude = Math.sqrt(fx * fx + fy * fy + fz * fz);
  
        result.L = { fx, fy, fz, magnitude };
      }
  
      // Return null if no valid force data found
      return Object.keys(result).length > 0 ? result : null;
    },
  
    openForcesDialogFromImport() {
      this.showImportDialog = false;
      // Trigger the hidden file input for forces files
      this.$refs.forcesFileInput.click();
    },
  
    handleForcesFileSelectFromImport(event) {
      const file = event.target.files[0];
      if (file) {
        this.forcesFile = file;
        // Open the forces dialog with the selected file
        this.showForcesDialog = true;
      }
      // Clear the input value so the same file can be selected again if needed
      event.target.value = '';
    },
  
    closeForcesDialog() {
      this.showForcesDialog = false;
      this.forcesFile = null;
    },
  
    handleForcesFileSelect(file) {
      this.forcesFile = file;
    },
  
    async loadForcesFile() {
      if (!this.forcesFile) return;
  
      this.loadingForces = true;
      try {
        const reader = new FileReader();
        reader.onload = (e) => {
          this.parseForcesData(e.target.result);
          this.showForcesDialog = false;
          this.showToast('success', 'Forces file loaded successfully!');
        };
        reader.readAsText(this.forcesFile);
      } catch (error) {
        console.error('Error loading forces file:', error);
        this.$toasted.error('Error loading forces file');
      } finally {
        this.loadingForces = false;
      }
    },
  
    // Helper method to categorize .mot files as motion or force files
    async categorizeMotFiles(motFiles) {
      const motionFiles = [];
      const forceFiles = [];
  
      for (const file of motFiles) {
        const isForceFile = await this.isForceMotFile(file);
        if (isForceFile) {
          forceFiles.push(file);
        } else {
          motionFiles.push(file);
        }
      }
  
      return { motionFiles, forceFiles };
    },
  
    // Check if a .mot file is a force file based on filename and content
    async isForceMotFile(file) {
      const fileName = file.name.toLowerCase();
      console.log(`Checking if ${file.name} is a force file...`);
  
      // First check: filename contains "force"
      if (fileName.includes('force')) {
        console.log(`${file.name} identified as force file by filename`);
        return true;
      }
  
      // Second check: examine column headers
      return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = (e) => {
          const content = e.target.result;
          const lines = content.split('\n');
  
          let headerEnded = false;
          let columnHeaders = [];
  
          for (let i = 0; i < lines.length; i++) {
            const line = lines[i].trim();
  
            if (line === 'endheader') {
              headerEnded = true;
              continue;
            }
  
            if (!headerEnded) continue;
  
            if (columnHeaders.length === 0) {
              // This is the column headers line
              columnHeaders = line.split(/\s+/);
              break;
            }
          }
  
          // Check for force-related column names (expanded to include more patterns)
          const forceKeywords = [
            'force', 'ground_force', 'grf',
            'force_vx', 'force_vy', 'force_vz',
            'force_px', 'force_py', 'force_pz',
            'ground_force_right', 'ground_force_left',
            'right_ground_force', 'left_ground_force',
            'moment', 'torque', 'cop'
          ];
  
          const hasForceColumns = columnHeaders.some(header =>
            forceKeywords.some(keyword =>
              header.toLowerCase().includes(keyword)
            )
          );
  
          if (hasForceColumns) {
            console.log(`${file.name} identified as force file by column headers:`, columnHeaders);
          } else {
            console.log(`${file.name} identified as motion file - no force columns found`);
          }
  
          resolve(hasForceColumns);
        };
  
        reader.onerror = () => {
          console.log(`Could not read ${file.name}, assuming motion file`);
          resolve(false);
        };
  
        reader.readAsText(file);
      });
    },
  
    // Process a force file (automatically associate with best animation)
    async processForceFile(forceFile) {
      console.log('Processing force file:', forceFile.name);
      if (this.animations.length === 0) {
        // Handle standalone force file - this is a simplified case
        this.selectedAnimationForForces = 0; // Use a default index
        this.forcesFile = forceFile;
        // Temporarily create a dummy animation if none exist
        if (!this.animations[0]) {
          this.animations[0] = { trialName: 'Standalone Forces', offset: new THREE.Vector3(), rotation: new THREE.Euler(0, 0, 0, 'XYZ'), data: { bodies: {} } };
        }
        this.$set(this.forcesVisible, '0', true);
        return new Promise((resolve) => {
          const reader = new FileReader();
          reader.onload = (e) => {
            this.parseForcesData(e.target.result);
            this.showToast('success', `Standalone forces loaded`);
            this.$nextTick(() => {
              if (this.renderer && this.scene && this.camera) {
                this.renderer.render(this.scene, this.camera);
              }
            });
            resolve();
          };
          reader.onerror = () => {
            this.$toasted.error(`Error reading force file: ${forceFile.name}`);
            resolve();
          };
          reader.readAsText(forceFile);
        });
      }
  
      // Initialize force visibility state for this animation if not set
      if (typeof this.forcesVisible === 'undefined') {
        this.forcesVisible = {};
      }
  
      // First, try to find an animation with "mono" in the fileName that doesn't have forces
      let targetAnimationIndex = -1;
      let foundMono = false;
  
      // Search for mono animation without forces
      for (let i = 0; i < this.animations.length; i++) {
        const anim = this.animations[i];
        if (anim.fileName && anim.fileName.includes('mono') && !this.forcesDatasets[i]) {
          targetAnimationIndex = i;
          foundMono = true;
          break;
        }
      }
  
      // If no mono animation found (or all mono animations have forces), use existing logic
      if (!foundMono) {
        // Find the first animation without forces, starting from the most recently added
        targetAnimationIndex = this.animations.length - 1; // Start with newest animation
        let foundAvailable = false;
        
        // Check from newest to oldest
        for (let i = this.animations.length - 1; i >= 0; i--) {
          if (!this.forcesDatasets[i]) {
            targetAnimationIndex = i;
            foundAvailable = true;
            break;
          }
        }
        
        // If all animations have forces, use the most recent one and replace
        if (!foundAvailable) {
          targetAnimationIndex = this.animations.length - 1;
          const animationName = this.animations[targetAnimationIndex].trialName || `Animation ${targetAnimationIndex + 1}`;
          this.$toasted.info(`Replacing existing forces for ${animationName}`);
        }
      }
  
      this.selectedAnimationForForces = targetAnimationIndex;
      this.forcesFile = forceFile;
  
      // Set initial visibility for this animation
      this.$set(this.forcesVisible, String(targetAnimationIndex), true);
  
      // Load the force file directly
      return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = (e) => {
          this.parseForcesData(e.target.result);
          this.showToast('success', `Forces loaded for ${this.animations[targetAnimationIndex].trialName || 'Animation ' + (targetAnimationIndex + 1)}`);
  
          // Ensure scene is rendered after force creation
          this.$nextTick(() => {
            if (this.renderer && this.scene && this.camera) {
              this.renderer.render(this.scene, this.camera);
            }
          });
  
          resolve();
        };
        reader.onerror = () => {
          this.$toasted.error(`Error reading force file: ${forceFile.name}`);
          resolve();
        };
        reader.readAsText(forceFile);
      });
    },
  
    parseForcesData(content) {
      const lines = content.split('\n');
      let headerEnded = false;
      let columnHeaders = [];
      const timeData = [];
      const forceData = {};
  
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
  
        if (line === 'endheader') {
          headerEnded = true;
          continue;
        }
  
        if (!headerEnded) continue;
  
        if (columnHeaders.length === 0) {
          // This is the column headers line
          columnHeaders = line.split(/\s+/);
  
          // Initialize force data arrays for each column
          columnHeaders.forEach(header => {
            if (header !== 'time') {
              forceData[header] = [];
            }
          });
          continue;
        }
  
        // Parse data lines
        if (line.length > 0) {
          const values = line.split(/\s+/).map(val => parseFloat(val));
          if (values.length === columnHeaders.length) {
            timeData.push(values[0]); // First column is time
  
            // Store force data for each column
            for (let j = 1; j < columnHeaders.length; j++) {
              forceData[columnHeaders[j]].push(values[j]);
            }
          }
        }
      }
  
      // Map column names to standard format for compatibility
      const mappedForceData = this.mapForceColumns(forceData, columnHeaders);
  
      // Store forces data for the selected animation
      const animationIndex = this.selectedAnimationForForces;
      this.forcesDatasets[animationIndex] = {
        time: timeData,
        columns: columnHeaders,
        data: mappedForceData,
        originalData: forceData, // Keep original data for reference
        associatedAnimationIndex: animationIndex,
        fileName: this.forcesFile ? this.forcesFile.name : 'Forces Data'
      };
  
      // Initialize colors for new force dataset
      if (!this.forceColors[animationIndex]) {
        this.$set(this.forceColors, animationIndex, '#00ff00'); // Default green color
        this.$set(this.forceDisplayColors, animationIndex, '#00ff00');
      }
  
      // Set initial visibility for this animation
      this.$set(this.forcesVisible, String(animationIndex), true);
  
      // For standalone forces, set up the frames array if it doesn't exist
      if (!this.frames || this.frames.length === 0) {
        this.frames = timeData;
        this.frame = 0;
        this.updateDisplayedTime(0);
        console.log('Set up frames for standalone forces:', {
          totalFrames: this.frames.length,
          timeRange: [this.frames[0], this.frames[this.frames.length - 1]]
        });
      }
  
      this.createForceArrows();
    },
  
    // New method to map different column naming conventions to standard format
    mapForceColumns(forceData, columnHeaders) {
      const mappedData = { ...forceData };
      
      // Define mapping patterns for different naming conventions
      const columnMappings = {
        // Pattern 1: R_ground_force_vx, L_ground_force_vx (current expected format)
        'R_ground_force_vx': ['R_ground_force_vx', 'ground_force_right_vx', 'right_ground_force_vx'],
        'R_ground_force_vy': ['R_ground_force_vy', 'ground_force_right_vy', 'right_ground_force_vy'],
        'R_ground_force_vz': ['R_ground_force_vz', 'ground_force_right_vz', 'right_ground_force_vz'],
        'R_ground_force_px': ['R_ground_force_px', 'ground_force_right_px', 'right_ground_force_px'],
        'R_ground_force_py': ['R_ground_force_py', 'ground_force_right_py', 'right_ground_force_py'],
        'R_ground_force_pz': ['R_ground_force_pz', 'ground_force_right_pz', 'right_ground_force_pz'],
        
        'L_ground_force_vx': ['L_ground_force_vx', 'ground_force_left_vx', 'left_ground_force_vx'],
        'L_ground_force_vy': ['L_ground_force_vy', 'ground_force_left_vy', 'left_ground_force_vy'],
        'L_ground_force_vz': ['L_ground_force_vz', 'ground_force_left_vz', 'left_ground_force_vz'],
        'L_ground_force_px': ['L_ground_force_px', 'ground_force_left_px', 'left_ground_force_px'],
        'L_ground_force_py': ['L_ground_force_py', 'ground_force_left_py', 'left_ground_force_py'],
        'L_ground_force_pz': ['L_ground_force_pz', 'ground_force_left_pz', 'left_ground_force_pz'],
      };
  
      // Apply mappings
      Object.keys(columnMappings).forEach(standardName => {
        const possibleNames = columnMappings[standardName];
        
        // Find which column name exists in the data
        for (const possibleName of possibleNames) {
          if (forceData[possibleName]) {
            mappedData[standardName] = forceData[possibleName];
            console.log(`Mapped ${possibleName} to ${standardName}`);
            break;
          }
        }
      });
  
      // Log what columns were found and mapped
      console.log('Original columns:', columnHeaders);
      console.log('Mapped force data keys:', Object.keys(mappedData).filter(key => 
        key.includes('ground_force') || key.includes('force')
      ));
      
      // Debug: Check if mapping was successful
      const hasRightForces = mappedData.R_ground_force_vx && mappedData.R_ground_force_vy && mappedData.R_ground_force_vz;
      const hasLeftForces = mappedData.L_ground_force_vx && mappedData.L_ground_force_vy && mappedData.L_ground_force_vz;
      console.log('Mapping success check:', {
        hasRightForces,
        hasLeftForces,
        rightForceData: hasRightForces ? 'Mapped successfully' : 'Not found',
        leftForceData: hasLeftForces ? 'Mapped successfully' : 'Not found'
      });
  
      return mappedData;
    },
  
    createArrowHeadGeometry() {
      // Create a traditional arrow head using CylinderGeometry
      // This creates a pointed arrow head that tapers to a point
      const arrowHead = new THREE.CylinderGeometry(
        0,        // radiusTop (pointed tip)
        0.02,     // radiusBottom (base width)
        0.1,      // height
        8,        // radialSegments
        1,        // heightSegments
        false     // openEnded
      );
  
      // Don't rotate the geometry here - keep it aligned with Y-axis like the shaft
      // The rotation will be applied to the mesh during updates
  
      return arrowHead;
    },
  
    createForceArrows() {
      if (!this.scene || this.animations.length === 0) return;
  
      this.clearForceArrows();
  
      // Create traditional arrow head geometry (shared across animations)
      const arrowGeometry = this.createArrowHeadGeometry();
  
      // Create line geometry for arrow shaft using cylinder for better appearance (shared across animations)
      const shaftGeometry = new THREE.CylinderGeometry(0.004, 0.004, 1, 8);
  
      // Map force platforms with both force vectors and center of pressure
      const forceToFootMapping = [
        {
          platform: 'R',
          footSegment: 'calcn_r',
          forceColumns: ['R_ground_force_vx', 'R_ground_force_vy', 'R_ground_force_vz'],
          copColumns: ['R_ground_force_px', 'R_ground_force_py', 'R_ground_force_pz']
        },
        {
          platform: 'L',
          footSegment: 'calcn_l',
          forceColumns: ['L_ground_force_vx', 'L_ground_force_vy', 'L_ground_force_vz'],
          copColumns: ['L_ground_force_px', 'L_ground_force_py', 'L_ground_force_pz']
        }
      ];
  
      // Create force arrows for each animation that has force data
      Object.keys(this.forcesDatasets).forEach(animationIndexStr => {
        const animationIndex = parseInt(animationIndexStr);
        const forcesData = this.forcesDatasets[animationIndex];
        const targetAnimation = this.animations[animationIndex];
  
                 if (!targetAnimation || !forcesData) {
           return;
         }
  
        // Check if the selected animation has required foot segments
        const hasRequiredSegments = forceToFootMapping.some(mapping =>
          targetAnimation.data.bodies[mapping.footSegment]
        );
  
        if (!hasRequiredSegments) {
          return;
        }
  
        forceToFootMapping.forEach(mapping => {
          if (!targetAnimation.data.bodies[mapping.footSegment]) return;
  
          // Check if force columns exist in the data (try both mapped and original column names)
          const hasForceData = mapping.forceColumns.some(col => {
            // Check mapped column name first
            if (forcesData.data[col]) return true;
            
            // If not found, try original column names as fallback
            if (col === 'R_ground_force_vx' && forcesData.data.ground_force_right_vx) return true;
            if (col === 'R_ground_force_vy' && forcesData.data.ground_force_right_vy) return true;
            if (col === 'R_ground_force_vz' && forcesData.data.ground_force_right_vz) return true;
            if (col === 'L_ground_force_vx' && forcesData.data.ground_force_left_vx) return true;
            if (col === 'L_ground_force_vy' && forcesData.data.ground_force_left_vy) return true;
            if (col === 'L_ground_force_vz' && forcesData.data.ground_force_left_vz) return true;
            
            return false;
          });
          if (!hasForceData) return;
  
          // Create force arrow group for this foot
          const footForceGroup = new THREE.Group();
          footForceGroup.name = `forces_${animationIndex}_${mapping.platform}`;
          footForceGroup.userData = {
            platform: mapping.platform,
            footSegment: mapping.footSegment,
            animationIndex: animationIndex
          };
  
          // Create single combined force arrow (resultant force vector)
          const arrowGroup = new THREE.Group();
          arrowGroup.visible = true; // Ensure initially visible
  
          // Create materials with per-animation colors
          const arrowMaterial = new THREE.MeshPhongMaterial({
            color: new THREE.Color(this.getForceColor(animationIndex)),
            transparent: true,
            opacity: 0.9
          });
  
          const shaftMaterial = new THREE.MeshPhongMaterial({
            color: new THREE.Color(this.getForceColor(animationIndex)),
            transparent: true,
            opacity: 0.9
          });
  
          // Create arrow head
          const arrowHead = new THREE.Mesh(arrowGeometry, arrowMaterial);
          arrowGroup.add(arrowHead);
  
          // Create arrow shaft (cylinder)
          const shaft = new THREE.Mesh(shaftGeometry.clone(), shaftMaterial);
          arrowGroup.add(shaft);
  
          arrowGroup.name = `force_${animationIndex}_${mapping.platform}_resultant`;
          arrowGroup.userData = {
            platform: mapping.platform,
            forceColumns: mapping.forceColumns,
            copColumns: mapping.copColumns,
            animationIndex: animationIndex
          };
  
          footForceGroup.add(arrowGroup);
          footForceGroup.visible = true; // Ensure parent group is visible
          this.scene.add(footForceGroup);
          this.forceArrows.push(footForceGroup);
        });
      });
  
      console.log(`Force arrows created for ${Object.keys(this.forcesDatasets).length} animations: ${this.forceArrows.length} foot segments`);
      console.log('Force arrows list:', this.forceArrows.map(arrow => ({
        name: arrow.name,
        userData: arrow.userData,
        visible: arrow.visible,
        children: arrow.children.length
      })));
  
      // Debug: Update for current frame immediately
      if (this.frames && this.frame < this.frames.length) {
        console.log('Updating force arrows for current frame:', this.frame);
        this.updateForceArrows(this.frame);
      }
  
      // Render the scene after creating force arrows
    if (this.renderer && this.scene && this.camera) {
      this.renderer.render(this.scene, this.camera);
    }
    },
  
    updateForceArrows(frameIndex) {
      if (!this.showForces || this.forceArrows.length === 0) {
        console.log('updateForceArrows skipped:', { showForces: this.showForces, forceArrowsLength: this.forceArrows.length });
        return;
      }
  
      // Handle standalone forces (no animation frames)
      let currentTime;
      if (!this.frames || this.frames.length === 0) {
        // For standalone forces, use the force data's own time array
        const forcesData = this.forcesDatasets[Object.keys(this.forcesDatasets)[0]];
        if (!forcesData || !forcesData.time || forcesData.time.length === 0) {
          return;
        }
        const timeIndex = Math.min(frameIndex, forcesData.time.length - 1);
        currentTime = forcesData.time[timeIndex];
      } else {
        // For forces associated with animations, use the animation's time
        currentTime = this.frames[frameIndex];
      }
      // Removed excessive logging - only log when debugging is needed
  
      this.forceArrows.forEach(footForceGroup => {
        const groupData = footForceGroup.userData;
        if (!groupData || typeof groupData.animationIndex === 'undefined') return;
  
        // Get the force data and animation for this specific arrow group
        const animationIndex = groupData.animationIndex;
        const forcesData = this.forcesDatasets[animationIndex];
        const animation = this.animations[animationIndex];
  
        if (!forcesData || !animation) return;
  
        // Find the closest time index in forces data for this animation
        let forceFrameIndex = 0;
        for (let i = 0; i < forcesData.time.length; i++) {
          if (Math.abs(forcesData.time[i] - currentTime) < Math.abs(forcesData.time[forceFrameIndex] - currentTime)) {
            forceFrameIndex = i;
          }
        }
  
        // Get COP position from the first child arrow (they should all have the same COP)
        const firstArrow = footForceGroup.children[0];
        if (!firstArrow || !firstArrow.userData || !firstArrow.userData.copColumns) return;
  
        const copColumns = firstArrow.userData.copColumns;
  
        // Get COP position from forces data
        let copPosition = new THREE.Vector3(0, 0, 0);
        let hasCopData = false;
  
        if (copColumns.length >= 3) {
          const copX = forcesData.data[copColumns[0]] ?
                      forcesData.data[copColumns[0]][forceFrameIndex] || 0 : 0;
          const copY = forcesData.data[copColumns[1]] ?
                      forcesData.data[copColumns[1]][forceFrameIndex] || 0 : 0;
          const copZ = forcesData.data[copColumns[2]] ?
                      forcesData.data[copColumns[2]][forceFrameIndex] || 0 : 0;
  
          // Only use COP if at least one coordinate is non-zero
          if (copX !== 0 || copY !== 0 || copZ !== 0) {
            copPosition.set(copX, copY, copZ);
            hasCopData = true;
          }
        }
  
        // Fallback to foot position if no COP data available
        if (!hasCopData && groupData.footSegment) {
          const footBody = animation.data.bodies[groupData.footSegment];
          if (footBody && footBody.translation[frameIndex]) {
            copPosition.set(
              footBody.translation[frameIndex][0],
              footBody.translation[frameIndex][1],
              footBody.translation[frameIndex][2]
            );
          }
        }
  
        // Apply animation offset
        copPosition.add(animation.offset);
        footForceGroup.position.copy(copPosition);
  
                // Debug logging for COP positioning (commented out to reduce console spam)
          // if (frameIndex === 0 || frameIndex % 30 === 0) {
          //   console.log(`COP debug - Animation ${animationIndex}:`, {
          //     copPosition: copPosition.toArray(),
          //     hasCopData,
          //     animationOffset: animation.offset
          //   });
          // }
  
        // Update each force arrow in the group
        footForceGroup.children.forEach(arrowGroup => {
          const arrowData = arrowGroup.userData;
          if (!arrowData || !arrowData.forceColumns) return;
  
          // Calculate resultant force vector
          const forceVector = new THREE.Vector3(0, 0, 0);
          const forceColumns = arrowData.forceColumns;
  
          if (forceColumns.length >= 3) {
            // Helper function to get force value with fallback to original column names
            const getForceValue = (mappedCol, originalCol) => {
              if (forcesData.data[mappedCol]) {
                return forcesData.data[mappedCol][forceFrameIndex] || 0;
              }
              if (forcesData.data[originalCol]) {
                return forcesData.data[originalCol][forceFrameIndex] || 0;
              }
              return 0;
            };
  
            const fx = getForceValue(forceColumns[0], 
              forceColumns[0] === 'R_ground_force_vx' ? 'ground_force_right_vx' : 
              forceColumns[0] === 'L_ground_force_vx' ? 'ground_force_left_vx' : null);
            const fy = getForceValue(forceColumns[1], 
              forceColumns[1] === 'R_ground_force_vy' ? 'ground_force_right_vy' : 
              forceColumns[1] === 'L_ground_force_vy' ? 'ground_force_left_vy' : null);
            const fz = getForceValue(forceColumns[2], 
              forceColumns[2] === 'R_ground_force_vz' ? 'ground_force_right_vz' : 
              forceColumns[2] === 'L_ground_force_vz' ? 'ground_force_left_vz' : null);
  
            forceVector.set(fx, fy, fz);
          }
  
          // Calculate original force magnitude before scaling
          const originalMagnitude = forceVector.length();
  
          // Debug logging (commented out to reduce console spam)
          // if (frameIndex === 0 || frameIndex % 30 === 0) { // Log every 30 frames to avoid spam
          //   const mappedFx = forcesData.data[forceColumns[0]] ? forcesData.data[forceColumns[0]][forceFrameIndex] : 'missing';
          //   const mappedFy = forcesData.data[forceColumns[1]] ? forcesData.data[forceColumns[1]][forceFrameIndex] : 'missing';
          //   const mappedFz = forcesData.data[forceColumns[2]] ? forcesData.data[forceColumns[2]][forceFrameIndex] : 'missing';
          //   
          //   // Get original column names for comparison
          //   const originalColX = forceColumns[0] === 'R_ground_force_vx' ? 'ground_force_right_vx' : 
          //                       forceColumns[0] === 'L_ground_force_vx' ? 'ground_force_left_vx' : forceColumns[0];
          //   const originalColY = forceColumns[1] === 'R_ground_force_vy' ? 'ground_force_right_vy' : 
          //                       forceColumns[1] === 'L_ground_force_vy' ? 'ground_force_left_vy' : forceColumns[1];
          //   const originalColZ = forceColumns[2] === 'R_ground_force_vz' ? 'ground_force_right_vz' : 
          //                       forceColumns[2] === 'L_ground_force_vz' ? 'ground_force_left_vz' : forceColumns[2];
          //   
          //   const originalFx = forcesData.data[originalColX] ? forcesData.data[originalColX][forceFrameIndex] : 'missing';
          //   const originalFy = forcesData.data[originalColY] ? forcesData.data[originalColY][forceFrameIndex] : 'missing';
          //   const originalFz = forcesData.data[originalColZ] ? forcesData.data[originalColZ][forceFrameIndex] : 'missing';
          //   
          //   console.log(`Force debug - Animation ${animationIndex}, Platform ${arrowData.platform}:`, {
          //     mapped: { fx: mappedFx, fy: mappedFy, fz: mappedFz },
          //     original: { fx: originalFx, fy: originalFy, fz: originalFz },
          //     final: { fx: forceVector.x, fy: forceVector.y, fz: forceVector.z },
          //     magnitude: originalMagnitude,
          //     frameIndex: forceFrameIndex
          //   });
          // }
  
          // Update arrow visibility based on original force magnitude
          arrowGroup.visible = originalMagnitude > this.forceMinMagnitude;
  
          // Arrow visibility logging (commented out to reduce console spam)
          // if (frameIndex === 0 || frameIndex % 30 === 0) {
          //   console.log(`Arrow visibility - Animation ${animationIndex}, Platform ${arrowData.platform}: visible=${arrowGroup.visible}, magnitude=${originalMagnitude}`);
          // }
  
          if (arrowGroup.visible) {
            // Scale the force vector for display
            forceVector.multiplyScalar(this.forceScale);
            const scaledLength = forceVector.length();
  
            // Update shaft (cylinder) and arrow head
            const arrowHead = arrowGroup.children[0]; // Arrow head is first child
            const shaft = arrowGroup.children[1]; // Shaft is second child
  
            if (shaft && arrowHead && scaledLength > 0) {
              const direction = forceVector.clone().normalize();
  
              // Reset transformations
              shaft.position.set(0, 0, 0);
              shaft.rotation.set(0, 0, 0);
              shaft.scale.set(1, 1, 1);
              arrowHead.position.set(0, 0, 0);
              arrowHead.rotation.set(0, 0, 0);
  
              // Position shaft center at half the force vector length
              shaft.position.copy(forceVector.clone().multiplyScalar(0.5));
  
              // Scale shaft to match force vector length
              shaft.scale.set(1, scaledLength, 1);
  
              // Create rotation matrix to align cylinder (which points up by default) with force direction
              const up = new THREE.Vector3(0, 1, 0);
              const quaternion = new THREE.Quaternion();
              quaternion.setFromUnitVectors(up, direction);
              shaft.setRotationFromQuaternion(quaternion);
  
              // Position arrow head at the tip of the force vector
              arrowHead.position.copy(forceVector);
  
              // Rotate arrow head to point in force direction
              arrowHead.setRotationFromQuaternion(quaternion);
            }
          }
        });
      });
  
    // Render the scene after updating force arrows
    if (this.renderer && this.scene && this.camera) {
      this.renderer.render(this.scene, this.camera);
    }
  },
  
    clearForceArrows() {
      this.forceArrows.forEach(arrowGroup => {
        if (this.scene) {
          this.scene.remove(arrowGroup);
        }
  
        // Dispose of geometries and materials
        arrowGroup.traverse((child) => {
          if (child.geometry) child.geometry.dispose();
          if (child.material) {
            if (Array.isArray(child.material)) {
              child.material.forEach(mat => mat.dispose());
            } else {
              child.material.dispose();
            }
          }
        });
      });
    this.forceArrows = [];
  },

  ensureProjectionCanvas() {
    const canvas = this.$refs.videoProjectionCanvas;
    const video = this.$refs.videoPreview;
    if (!canvas || !video) {
      return null;
    }
    const width = video.clientWidth || video.videoWidth || canvas.width;
    const height = video.clientHeight || video.videoHeight || canvas.height;
    if (!width || !height) {
      return canvas;
    }
    const dpr = window.devicePixelRatio || 1;
    const displayWidth = Math.round(width);
    const displayHeight = Math.round(height);
    if (canvas.width !== displayWidth * dpr || canvas.height !== displayHeight * dpr) {
      canvas.width = displayWidth * dpr;
      canvas.height = displayHeight * dpr;
      canvas.style.width = `${displayWidth}px`;
      canvas.style.height = `${displayHeight}px`;
    }
    const ctx = canvas.getContext('2d');
    if (ctx) {
      if (typeof ctx.resetTransform === 'function') {
        ctx.resetTransform();
      } else {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
      }
    }
    return canvas;
  },
  clearProjectionCanvas() {
    const canvas = this.$refs.videoProjectionCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  },
  drawProjectedSkeleton() {
    if (!this.videoOverlayMode || !this.videoFile) {
      this.clearProjectionCanvas();
      return;
    }

    const canvas = this.ensureProjectionCanvas();
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }

    const video = this.$refs.videoPreview;
    const displayWidth = video ? (video.clientWidth || video.videoWidth || canvas.width) : canvas.width;
    const displayHeight = video ? (video.clientHeight || video.videoHeight || canvas.height) : canvas.height;

    const subject = this.resolveActiveSubject && this.resolveActiveSubject();
    if (!subject || subject.type !== 'smpl') {
      this.clearProjectionCanvas();
      return;
    }

    const sequence = subject.sequence;
    if (!sequence) {
      this.clearProjectionCanvas();
      return;
    }

    const projectedFrames = this.ensureSequenceProjectionCache(sequence);
    if (!projectedFrames || !Array.isArray(projectedFrames)) {
      this.clearProjectionCanvas();
      return;
    }

    const frameIndex = sequence.lastRenderedFrame >= 0
      ? sequence.lastRenderedFrame
      : Math.min(Math.max(this.frame, 0), projectedFrames.length - 1);

    const frameProjection = projectedFrames[Math.min(frameIndex, projectedFrames.length - 1)];
    if (!frameProjection) {
      this.clearProjectionCanvas();
      return;
    }

    const fallbackWidth = this.$refs.videoPreview?.videoWidth || displayWidth;
    const fallbackHeight = this.$refs.videoPreview?.videoHeight || displayHeight;
    const imageSize = Array.isArray(sequence.projectedImageSize)
      ? this.normalizeImageSize(sequence.projectedImageSize)
      : (this.cameraImageSize || null);
    const imageWidth = imageSize && Number.isFinite(Number(imageSize.width)) && Number(imageSize.width) > 0
      ? Number(imageSize.width)
      : fallbackWidth;
    const imageHeight = imageSize && Number.isFinite(Number(imageSize.height)) && Number(imageSize.height) > 0
      ? Number(imageSize.height)
      : fallbackHeight;
    const scaleX = imageWidth ? displayWidth / imageWidth : 1;
    const scaleY = imageHeight ? displayHeight / imageHeight : 1;

    const dpr = window.devicePixelRatio || 1;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(0, 255, 255, 0.85)';
    ctx.beginPath();
    const edges = sequence.skeletonEdges || [];
    edges.forEach(([parent, child]) => {
      const pIndex = parent * 2;
      const cIndex = child * 2;
      const pu = frameProjection[pIndex];
      const pv = frameProjection[pIndex + 1];
      const cu = frameProjection[cIndex];
      const cv = frameProjection[cIndex + 1];
      if (!Number.isFinite(pu) || !Number.isFinite(pv) || !Number.isFinite(cu) || !Number.isFinite(cv)) {
        return;
      }
      ctx.moveTo(pu * scaleX, pv * scaleY);
      ctx.lineTo(cu * scaleX, cv * scaleY);
    });
    ctx.stroke();

    ctx.fillStyle = 'rgba(0, 255, 255, 0.95)';
    const jointCount = sequence.jointCount || frameProjection.length / 2;
    for (let i = 0; i < jointCount; i++) {
      const u = frameProjection[i * 2];
      const v = frameProjection[i * 2 + 1];
      if (!Number.isFinite(u) || !Number.isFinite(v)) {
        continue;
      }
      ctx.beginPath();
      ctx.arc(u * scaleX, v * scaleY, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
  },
  ensureSequenceProjectionCache(sequence) {
    if (!sequence || sequence.projectionDirty) {
      return null;
    }
    if (
      (!sequence.projectedFrames || sequence.projectedFrames.length === 0) &&
      sequence.projectedFramesBuffer &&
      Array.isArray(sequence.projectedFramesShape)
    ) {
      const [frames, joints, dims] = sequence.projectedFramesShape;
      const expectedLength = frames * joints * dims;
      if (
        dims === 2 &&
        frames > 0 &&
        joints > 0 &&
        sequence.projectedFramesBuffer.length >= expectedLength
      ) {
        const frameStride = joints * dims;
        const list = new Array(frames);
        for (let frame = 0; frame < frames; frame++) {
          list[frame] = sequence.projectedFramesBuffer.subarray(frame * frameStride, (frame + 1) * frameStride);
        }
        sequence.projectedFrames = list;
      }
    }
    return sequence.projectedFrames || null;
  },
  refreshSequenceProjectionValidity(sequence) {
    if (!sequence) return;
    const hasProjection = (Array.isArray(sequence.projectedFrames) && sequence.projectedFrames.length > 0) ||
      (sequence.projectedFramesBuffer && Array.isArray(sequence.projectedFramesShape));
    if (!hasProjection) {
      sequence.projectionDirty = true;
      return;
    }
    const offset = sequence.offset;
    const offsetIsZero = !offset ||
      (Math.abs(offset.x || 0) < 1e-6 &&
       Math.abs(offset.y || 0) < 1e-6 &&
       Math.abs(offset.z || 0) < 1e-6);
    const rotation = sequence.rotation;
    const rotationIsZero = !rotation ||
      (Math.abs(rotation.x || 0) < 1e-6 &&
       Math.abs(rotation.y || 0) < 1e-6 &&
       Math.abs(rotation.z || 0) < 1e-6);
    sequence.projectionDirty = !(offsetIsZero && rotationIsZero);
  },
  
    clearForceArrowsForAnimation(animationIndex) {
      // Remove force arrows for a specific animation
      const animationIndexInt = parseInt(animationIndex);
  
      // Filter out force arrows belonging to this animation
      const arrowsToRemove = this.forceArrows.filter(arrowGroup =>
        arrowGroup.userData && arrowGroup.userData.animationIndex === animationIndexInt
      );
  
      // Remove from scene and dispose resources
      arrowsToRemove.forEach(arrowGroup => {
        if (this.scene) {
          this.scene.remove(arrowGroup);
        }
  
        arrowGroup.traverse((child) => {
          if (child.geometry) child.geometry.dispose();
          if (child.material) {
            if (Array.isArray(child.material)) {
              child.material.forEach(mat => mat.dispose());
            } else {
              child.material.dispose();
            }
          }
        });
      });
  
      // Update forceArrows array
      this.forceArrows = this.forceArrows.filter(arrowGroup =>
        !arrowGroup.userData || arrowGroup.userData.animationIndex !== animationIndexInt
      );
  
      // Remove from forcesDatasets
      delete this.forcesDatasets[animationIndex];
  
      console.log(`Cleared force arrows for animation ${animationIndex}`);
    },
  
    getForceArrowCount(animationIndex) {
      // Count force arrows for a specific animation
      const animationIndexInt = parseInt(animationIndex);
      return this.forceArrows.filter(arrowGroup =>
        arrowGroup.userData && arrowGroup.userData.animationIndex === animationIndexInt
      ).length;
    },
  
    updateForceColor(colorValue, animationIndex) {
      let colorHex;
  
      // Handle v-color-picker input format
      if (colorValue && typeof colorValue === 'object') {
        if (colorValue.hex) {
          colorHex = '#' + colorValue.hex;
        }
      } else if (typeof colorValue === 'string') {
        colorHex = colorValue;
      }
  
      if (colorHex) {
        // Update color for specific animation index using $set for reactivity
        this.$set(this.forceColors, animationIndex, colorHex);
        this.$set(this.forceDisplayColors, animationIndex, colorHex);
  
                 // Update existing force colors for this specific animation
         this.updateForceArrowColors(animationIndex);
       }
     },
  
     updateForceArrowColors(animationIndex) {
      // Create THREE.Color object for proper color handling
       const threejsColor = new THREE.Color(this.getForceColor(animationIndex));
  
       // Update arrow colors for specific animation index
      this.forceArrows.forEach(platformGroup => {
         if (platformGroup.userData && platformGroup.userData.animationIndex === parseInt(animationIndex)) {
        platformGroup.children.forEach(arrowGroup => {
          arrowGroup.children.forEach(child => {
            if (child.material) {
              child.material.color.copy(threejsColor);
              child.material.needsUpdate = true;
            }
          });
        });
         }
      });
  
      // Re-render the scene
      if (this.renderer && this.scene && this.camera) {
        this.renderer.render(this.scene, this.camera);
      }
    },
  
    updateForceScale() {
      // Re-create force arrows with new scale
      if (Object.keys(this.forcesDatasets).length > 0) {
        this.createForceArrows();
        // Update for current frame
        if (this.frames && this.frame < this.frames.length) {
          this.updateForceArrows(this.frame);
        }
      }
    },
  
    updateForceMinMagnitude() {
      // Update force arrow visibility based on new threshold
      if (Object.keys(this.forcesDatasets).length > 0) {
        // Update for current frame
        if (this.frames && this.frames.length) {
          this.updateForceArrows(this.frame);
        } else if (this.forceArrows.length > 0) {
          // For standalone forces, update with current frame index
          this.updateForceArrows(this.frame || 0);
        }
      }
    },
  
    // Extract marker data from JSON animation files for plotting
    extractMarkerDataFromJson(jsonData, animationIndex, fileName) {
      // Check if the JSON contains marker data
      if (!jsonData || !jsonData.time || !jsonData.bodies) return;
  
      // Look for marker data in the JSON structure
      const markerData = {};
      const markerNames = [];
  
      // Find all bodies that have translation data (potential markers)
      Object.keys(jsonData.bodies).forEach(bodyKey => {
        const body = jsonData.bodies[bodyKey];
  
        // Check if this body has translation data
        if (body.translation && Array.isArray(body.translation) && body.translation.length > 0) {
                     // Only extract explicit markers - be very restrictive
  
           // 1. Check if the body name explicitly suggests it's a marker
           const nameIndicatesMarker = bodyKey && bodyKey.toLowerCase && (
             bodyKey.toLowerCase().includes('marker') ||
             bodyKey.toLowerCase().includes('sphere') ||
             bodyKey.toLowerCase().includes('point')
           );
  
           // 2. Check if it has geometry that explicitly suggests it's a marker
           let geometryIndicatesMarker = false;
           if (body.attachedGeometries && body.attachedGeometries.length > 0) {
             geometryIndicatesMarker = body.attachedGeometries.some(geom =>
               geom && geom.meshName && geom.meshName.toLowerCase && (
                 geom.meshName.toLowerCase().includes('marker') ||
                 geom.meshName.toLowerCase().includes('sphere') ||
                 geom.meshName.toLowerCase().includes('point')
               )
             );
           }
  
           // Only include if explicitly marked as a marker (no general body parts)
           if (nameIndicatesMarker || geometryIndicatesMarker) {
             // Extract marker name from body key
             const markerName = bodyKey && bodyKey.replace ? bodyKey.replace(/[^a-zA-Z0-9_]/g, '_') : 'unknown_marker';
             if (markerName) {
               markerNames.push(markerName);
  
               // Initialize marker data arrays
               markerData[markerName] = {
                 x: [],
                 y: [],
                 z: []
               };
  
               // Extract position data for each frame
               for (let frameIndex = 0; frameIndex < jsonData.time.length; frameIndex++) {
                 if (body.translation[frameIndex] && Array.isArray(body.translation[frameIndex])) {
                   markerData[markerName].x.push(body.translation[frameIndex][0] || 0);
                   markerData[markerName].y.push(body.translation[frameIndex][1] || 0);
                   markerData[markerName].z.push(body.translation[frameIndex][2] || 0);
                 } else {
                   markerData[markerName].x.push(0);
                   markerData[markerName].y.push(0);
                   markerData[markerName].z.push(0);
                 }
               }
             }
           }
        }
      });
  
      // If we found marker data, store it in markersDatasets
      if (markerNames.length > 0) {
        const parsedData = {
          header: { source: 'JSON file' },
          markers: markerNames,
          frames: jsonData.time.map((_, index) => index),
          times: jsonData.time,
          data: markerData,
          fileName: fileName
        };
  
        // Store dataset for this animation
        this.markersDatasets[animationIndex] = parsedData;
  
        // Set visibility to true for new marker dataset
        this.$set(this.markersVisible, String(animationIndex), true);
  
        // Initialize colors for new marker dataset
        if (!this.markerColors[animationIndex]) {
          this.$set(this.markerColors, animationIndex, '#ff0000'); // Default red color
          this.$set(this.markerDisplayColors, animationIndex, '#ff0000');
        }
  
        console.log(`Extracted ${markerNames.length} markers from JSON file ${fileName} for animation ${animationIndex}:`, markerNames);
      } else {
        console.log(`No marker data found in JSON file ${fileName}`);
      }
    },
  
    // Marker visualization methods
    openMarkersDialogFromImport() {
      this.showImportDialog = false;
      // Trigger the hidden file input for markers files
      this.$refs.markersFileInput.click();
    },
  
    handleMarkersFileSelectFromImport(event) {
      const file = event.target.files[0];
      if (file) {
        this.markersFile = file;
        // Open the markers dialog with the selected file
      this.showMarkersDialog = true;
      }
      // Clear the input value so the same file can be selected again if needed
      event.target.value = '';
    },
  
    closeMarkersDialog() {
      this.showMarkersDialog = false;
      this.markersFile = null;
    },
  
    handleMarkersFileSelect(event) {
      const file = event.target.files[0];
      if (file) {
        this.markersFile = file;
      }
      // Clear the input value so the same file can be selected again if needed
      event.target.value = '';
    },
  
    updateMarkerColor(colorValue, animationIndex) {
      let colorHex;
  
      // Handle v-color-picker input format
      if (colorValue && typeof colorValue === 'object') {
        if (colorValue.hex) {
          colorHex = '#' + colorValue.hex;
        }
      } else if (typeof colorValue === 'string') {
        colorHex = colorValue;
      }
  
      if (colorHex) {
        // Update color for specific animation index using $set for reactivity
        this.$set(this.markerColors, animationIndex, colorHex);
        this.$set(this.markerDisplayColors, animationIndex, colorHex);
  
        // Update existing marker colors for this specific animation
        this.updateMarkerSphereColors(animationIndex);
      }
    },
  
    updateMarkerSphereColors(animationIndex) {
      // Create THREE.Color object for proper color handling
      const threejsColor = new THREE.Color(this.getMarkerColor(animationIndex));
  
      // Update marker sphere colors for specific animation index
      this.markerSpheres.forEach(sphere => {
        if (sphere.material && sphere.userData.animationIndex === parseInt(animationIndex)) {
          sphere.material.color.copy(threejsColor);
          sphere.material.needsUpdate = true;
        }
      });
  
      // Re-render the scene
      if (this.renderer && this.scene && this.camera) {
        this.renderer.render(this.scene, this.camera);
      }
    },
  
    async loadMarkersFile() {
      if (!this.markersFile) return;
      this.loadingMarkers = true;
  
      // Set initial visibility for this animation
      const targetAnimationIndex = this.selectedAnimationForMarkers === null ? 0 : this.selectedAnimationForMarkers;
      this.$set(this.markersVisible, String(targetAnimationIndex), true);
  
      // Initialize marker visibility state if not set
      if (typeof this.markersVisible === 'undefined') {
        this.markersVisible = {};
      }
       try {
         const reader = new FileReader();
         reader.onload = (e) => {
          try {
          const wasEmpty = this.animations.length === 0;
          this.parseTrcFile(e.target.result, this.markersFile.name);
          this.showMarkersDialog = false;
          const message = wasEmpty ?
            'Markers file loaded as standalone visualization!' :
            'Markers file loaded successfully!';
          this.showToast('success', message);
          } catch (parseError) {
             console.error('Error parsing markers file:', parseError);
             this.$toasted.error('Error parsing markers file');
           } finally {
             this.loadingMarkers = false;
           }
         };
         reader.onerror = () => {
           console.error('Error reading markers file');
           this.$toasted.error('Error reading markers file');
           this.loadingMarkers = false;
         };
         reader.readAsText(this.markersFile);
       } catch (error) {
         console.error('Error loading markers file:', error);
         this.$toasted.error('Error loading markers file');
         this.loadingMarkers = false;
       }
     },
  
     parseTrcFile(content, fileName = 'markers.trc') {
       console.log('Parsing TRC file:', fileName);
       console.log('Content length:', content.length);
       console.log('First 500 characters:', content.substring(0, 500));
       
       const lines = content.trim().split('\n');
       console.log('Number of lines:', lines.length);
       console.log('First 5 lines:', lines.slice(0, 5));
  
       // Parse header information
       const header = {};
       let dataStartIndex = 0;
  
       // Find the header end and data start
       let headerNames = [];
       let headerValues = [];
       let markerNamesLineIndex = -1;
       
       for (let i = 0; i < lines.length; i++) {
         const line = lines[i] ? lines[i].trim() : '';
         if (!line) continue;
         
         if (line.includes('DataRate') || line.includes('CameraRate') || line.includes('NumFrames') || line.includes('NumMarkers') || line.includes('Units')) {
           // This is the header names line
           headerNames = line.split('\t');
           // The next line should contain the values
           if (i + 1 < lines.length) {
             const valueLine = lines[i + 1] ? lines[i + 1].trim() : '';
             if (valueLine) {
               headerValues = valueLine.split('\t');
               
               // Create header object from names and values
               for (let j = 0; j < headerNames.length && j < headerValues.length; j++) {
                 header[headerNames[j]] = headerValues[j];
               }
               console.log('Parsed header:', header);
             }
           }
         }
  
         // Check for column headers line (contains Frame# and Time)
         if (line.includes('Frame#') && line.includes('Time')) {
           // This is the marker names line, store it for later parsing
           markerNamesLineIndex = i;
           // Skip the coordinate labels line and find the actual data start
           for (let j = i + 1; j < lines.length; j++) {
             const dataLine = lines[j] ? lines[j].trim() : '';
             if (dataLine && /^\d+\s/.test(dataLine)) {  // Line starts with a number
               dataStartIndex = j;
               break;
             }
           }
           break;
         }
       }
  
       // Parse column headers - find the marker names line (should contain Frame# and Time)
       if (markerNamesLineIndex === -1) {
         for (let i = 0; i < dataStartIndex; i++) {
           if (lines[i] && lines[i].includes('Frame#') && lines[i].includes('Time')) {
             markerNamesLineIndex = i;
             break;
           }
         }
       }
  
       if (markerNamesLineIndex === -1) {
         throw new Error('Could not find marker names line (Frame# and Time) in TRC file');
       }
  
       const headerLine = lines[markerNamesLineIndex];
       if (!headerLine) {
         throw new Error('Header line is undefined');
       }
       
       const columnHeaders = headerLine.split('\t');
  
       // Extract marker names by finding non-empty columns after Frame# and Time
       const markerNames = [];
       for (let i = 2; i < columnHeaders.length; i++) {
         const headerName = columnHeaders[i];
         if (headerName && headerName.trim()) {
           // Remove coordinate suffixes like :X, :Y, :Z
           const markerName = headerName.replace(/:.*$/, '').trim();
           if (markerName && markerNames.indexOf(markerName) === -1) {
             markerNames.push(markerName);
           }
         }
       }
  
       // Parse data rows
       const frameData = [];
       const timeData = [];
       const markerData = {};
  
       // Initialize marker data arrays
       markerNames.forEach(name => {
         markerData[name] = {
           x: [], y: [], z: []
         };
       });
  
       // Parse each data row
       for (let i = dataStartIndex; i < lines.length; i++) {
         const line = lines[i].trim();
         if (!line) continue;
  
         const values = line.split('\t');
         if (values.length < 2) continue;
  
         const frame = parseInt(values[0]);
         const time = parseFloat(values[1]);
  
         frameData.push(frame);
         timeData.push(time);
  
         // Parse marker positions (every 3 values after frame and time)
         let markerIndex = 0;
         for (let j = 2; j < values.length && markerIndex < markerNames.length; j += 3) {
           const markerName = markerNames[markerIndex];
           const x = parseFloat(values[j]) || 0;
           const y = parseFloat(values[j + 1]) || 0;
           const z = parseFloat(values[j + 2]) || 0;
  
           // Apply unit conversion based on header units
           let xConverted = x;
           let yConverted = y;
           let zConverted = z;
           
           const units = header.Units ? header.Units.toLowerCase().trim() : '';
           
           switch (units) {
             case 'mm':
             case 'millimeters':
               // Convert from mm to meters
               xConverted = x / 1000;
               yConverted = y / 1000;
               zConverted = z / 1000;
               break;
             case 'cm':
             case 'centimeters':
               // Convert from cm to meters
               xConverted = x / 100;
               yConverted = y / 100;
               zConverted = z / 100;
               break;
             case 'm':
             case 'meters':
             case 'meter':
               // Already in meters, no conversion needed
               xConverted = x;
               yConverted = y;
               zConverted = z;
               break;
             case 'in':
             case 'inches':
               // Convert from inches to meters (1 inch = 0.0254 meters)
               xConverted = x * 0.0254;
               yConverted = y * 0.0254;
               zConverted = z * 0.0254;
               break;
             case 'ft':
             case 'feet':
               // Convert from feet to meters (1 foot = 0.3048 meters)
               xConverted = x * 0.3048;
               yConverted = y * 0.3048;
               zConverted = z * 0.3048;
               break;
             default:
               // Default assumption: mm to meters (for backward compatibility)
               // Also log a warning for debugging
               if (units && units !== '') {
                 console.warn(`Unknown units "${units}" in TRC file, assuming millimeters`);
               }
               xConverted = x / 1000;
               yConverted = y / 1000;
               zConverted = z / 1000;
               break;
           }
  
           markerData[markerName].x.push(xConverted);
           markerData[markerName].y.push(yConverted);
           markerData[markerName].z.push(zConverted);
  
           markerIndex++;
         }
       }
  
       // Store the parsed data
       const parsedData = {
         header: header,
         markers: markerNames,
         frames: frameData,
         times: timeData,
         data: markerData,
         fileName: fileName
       };
  
       // Debug: Log the first few marker positions to verify parsing
       console.log('TRC File parsing debug:');
       console.log('Header units:', header.Units);
       console.log('Number of markers:', markerNames.length);
       console.log('Number of frames:', frameData.length);
       if (markerNames.length > 0) {
         const firstMarker = markerNames[0];
         console.log(`First marker "${firstMarker}" positions:`, {
           x: markerData[firstMarker].x.slice(0, 5),
           y: markerData[firstMarker].y.slice(0, 5),
           z: markerData[firstMarker].z.slice(0, 5)
         });
         
         // Also log a few more markers to see the range
         console.log('Sample marker positions (first 3 markers, first 3 frames):');
         for (let i = 0; i < Math.min(3, markerNames.length); i++) {
           const marker = markerNames[i];
           console.log(`${marker}:`, {
             x: markerData[marker].x.slice(0, 3),
             y: markerData[marker].y.slice(0, 3),
             z: markerData[marker].z.slice(0, 3)
           });
         }
       }
  
       // Handle case where no animations exist - create a standalone marker visualization
       let animationIndex = this.selectedAnimationForMarkers;
  
       if (this.animations.length === 0 || animationIndex === null) {
         // For standalone marker files, set up the frames for animation control
        if (this.frames.length === 0) {
         this.frames = timeData;
         this.frame = 0;
         if (timeData.length > 0) {
           this.updateDisplayedTime(0);
         } else {
           this.time = '0.000';
         }
        }
  
         // Calculate frame rate for marker data
         if(!this.frameRate) {
           this.frameRate = this.calculateFrameRate(timeData);
         }
  
         // Initialize the trial object for standalone markers
         this.trial = { results: [] };
  
         // Set animation index for markers
         if (this.animations.length === 0) {
           // Find next available index for standalone markers
           animationIndex = this.getNextAvailableMarkerIndex();
         } else {
           animationIndex = this.selectedAnimationForMarkers || 0;
         }
  
         this.selectedAnimationForMarkers = animationIndex;
       } else if (animationIndex === undefined) {
         // If no animation is selected but animations exist, use the first one
         animationIndex = 0;
         this.selectedAnimationForMarkers = 0;
       }
  
       // Store dataset for selected animation
       this.markersDatasets[animationIndex] = parsedData;
  
       // Debug: Log the stored data
       console.log('Stored marker dataset:', {
         animationIndex,
         dataset: this.markersDatasets[animationIndex],
         totalDatasets: Object.keys(this.markersDatasets).length
       });
  
       // Set visibility to true for new marker dataset
       this.$set(this.markersVisible, String(animationIndex), true);
  
       // Initialize colors for new marker dataset
       if (!this.markerColors[animationIndex]) {
         this.$set(this.markerColors, animationIndex, '#ff0000'); // Default red color
         this.$set(this.markerDisplayColors, animationIndex, '#ff0000');
       }
  
       // Store marker time data for syncing
       this.markerTimeData = {
         times: timeData,
         frames: frameData
       };
  
       // Initialize scene if it doesn't exist
       if (!this.scene && !this.sceneInitializing) {
         console.log('Initializing scene for standalone markers...');
         this.sceneInitializing = true;
         // Wait for DOM to be ready before initializing scene
         this.$nextTick(() => {
           this.$nextTick(() => {
             this.initScene();
             // Create marker spheres after scene is initialized
             this.$nextTick(() => {
               this.createMarkerSpheres();
               this.handlePostMarkerCreation();
             });
           });
         });
       } else {
         console.log('Scene already exists, using existing scene');
         // Create marker spheres
         this.createMarkerSpheres();
         this.handlePostMarkerCreation();
       }
     },
  
           handlePostMarkerCreation() {
        // For standalone marker files, start the animation loop and render first frame
        if (this.animations.length === 0) {
          this.animate();
          this.animateOneFrame();
  
          // Position camera to view markers
          this.positionCameraForMarkers();
  
          // Calculate animation duration for headless operation
          if (this.frames && this.frames.length > 0 && this.frameRate > 0) {
            this.animationDurationInSeconds = (this.frames.length - 1) / this.frameRate;
          }
  
          // Signal that all visuals are loaded for headless operation
          window.allVisualsLoaded = true;
        }
  
       // Clear any existing selection
       this.selectedMarker = null;
      },
  
     getNextAvailableMarkerIndex() {
       // Find the next available index for standalone markers
       let index = 0;
       while (this.markersDatasets[index]) {
         index++;
       }
       return index;
     },
  
     getMarkerVisibility(animationIndex) {
       // Return visibility for specific marker dataset
       // Ensure consistent key type (convert to string)
       const key = String(animationIndex);
       if (this.markersVisible[key] === undefined) {
         return true; // Default to visible
       }
       return this.markersVisible[key];
     },
  
     getMarkerColor(animationIndex) {
       // Return color for specific marker dataset
       if (this.markerColors[animationIndex] === undefined) {
         return '#ff0000'; // Default red color
       }
       return this.markerColors[animationIndex];
     },
  
     getMarkerDisplayColor(animationIndex) {
       // Ensure display color exists for color picker
       if (this.markerDisplayColors[animationIndex] === undefined) {
         this.$set(this.markerDisplayColors, animationIndex, this.getMarkerColor(animationIndex));
       }
       return this.markerDisplayColors[animationIndex];
     },

     getMarkerSetLabel(animationIndex) {
       const data = this.markersDatasets[animationIndex];
       return data?.fileName || 'Set ' + (parseInt(animationIndex) + 1);
     },

     getForceColor(animationIndex) {
       // Return color for specific force dataset
       if (this.forceColors[animationIndex] === undefined) {
         return '#00ff00'; // Default green color
       }
       return this.forceColors[animationIndex];
     },
  
     getForceDisplayColor(animationIndex) {
       // Ensure display color exists for color picker
       if (this.forceDisplayColors[animationIndex] === undefined) {
         this.$set(this.forceDisplayColors, animationIndex, this.getForceColor(animationIndex));
       }
       return this.forceDisplayColors[animationIndex];
     },
  
     createMarkerSpheres() {
       // Clear existing marker spheres
       this.clearMarkerSpheres();
  
       // Check if scene is initialized
       if (!this.scene && !this.sceneInitializing) {
         console.error('Scene not initialized when creating marker spheres');
         console.log('Attempting to initialize scene...');
         this.sceneInitializing = true;
         this.$nextTick(() => {
           this.$nextTick(() => {
             this.initScene();
             this.$nextTick(() => {
               this.createMarkerSpheres();
             });
           });
         });
         return;
       }
  
       // Create spheres for all marker datasets
       Object.keys(this.markersDatasets).forEach(animationIndex => {
       const markersData = this.markersDatasets[animationIndex];
  
       if (!markersData) {
           console.error('No markers data found for animation index:', animationIndex);
         return;
       }
  
       const markerNames = markersData.markers;
       const sphereGeometry = new THREE.SphereGeometry(this.markerSize / 1000, 16, 16); // Convert to meters
       const sphereMaterial = new THREE.MeshPhongMaterial({
           color: new THREE.Color(this.getMarkerColor(animationIndex)),
         transparent: true,
         opacity: 0.8
       });
  
         // Create spheres for each marker in this dataset
       markerNames.forEach(markerName => {
         const sphere = new THREE.Mesh(sphereGeometry, sphereMaterial.clone());
           sphere.name = `${markerName}_${animationIndex}`;
         sphere.userData = {
           type: 'marker',
           markerName: markerName,
             animationIndex: parseInt(animationIndex)
         };
  
         // Set initial position (frame 0)
         if (markersData.data[markerName] && markersData.data[markerName].x.length > 0) {
             const x = markersData.data[markerName].x[0];
             const y = markersData.data[markerName].y[0];
             const z = markersData.data[markerName].z[0];
             sphere.position.set(x, y, z);
             console.log(`Created marker ${markerName} (dataset ${animationIndex}) at position (${x.toFixed(3)}, ${y.toFixed(3)}, ${z.toFixed(3)})`);
             
             // Debug: Check if position is very small (indicating potential unit conversion issue)
             if (Math.abs(x) < 0.001 && Math.abs(y) < 0.001 && Math.abs(z) < 0.001) {
               console.warn(`Warning: Marker ${markerName} has very small position values. This might indicate a unit conversion issue.`);
             }
           } else {
             console.warn(`No data found for marker ${markerName} in dataset ${animationIndex}`);
           }
  
           // Set visibility based on marker visibility state
           sphere.visible = this.getMarkerVisibility(parseInt(animationIndex));
  
         // Add to scene
         this.scene.add(sphere);
         this.markerSpheres.push(sphere);
         });
       });
  
       console.log(`Created marker spheres for ${Object.keys(this.markersDatasets).length} datasets. Total spheres: ${this.markerSpheres.length}`);
  
       // Add click event listener for marker selection
       this.addMarkerClickListener();
  
       // Update markers for current frame
       this.updateMarkerPositions();
  
       // Re-render the scene
       if (this.renderer && this.scene && this.camera) {
         this.renderer.render(this.scene, this.camera);
       }
     },
  
     clearMarkerSpheres() {
       // Remove existing marker spheres from scene
       this.markerSpheres.forEach(sphere => {
         if (this.scene) {
           this.scene.remove(sphere);
         }
  
         // Dispose of geometry and material
         if (sphere.geometry) sphere.geometry.dispose();
         if (sphere.material) sphere.material.dispose();
       });
  
       this.markerSpheres = [];
  
       // Clear measurement data
       this.clearMeasurement();
  
       // Clear marker labels
       Object.values(this.markerLabels).forEach(label => {
         if (this.scene) {
           this.scene.remove(label);
         }
         if (label.material && label.material.map) {
           label.material.map.dispose();
         }
         if (label.material) label.material.dispose();
       });
  
       this.markerLabels = {};
     },
  
     updateMarkerPositions() {
       if (!this.showMarkers || this.markerSpheres.length === 0) return;
  
       // Use the frame reference for marker data
       if (!this.frames || this.frame >= this.frames.length || this.frame < 0) return;
  
       // For standalone marker files, use frame index directly
       const useFrameIndex = this.animations.length === 0;
       const currentTime = useFrameIndex ? this.frame : parseFloat(this.frames[this.frame]);
  
       // Update each marker sphere position
       this.markerSpheres.forEach(sphere => {
         const markerName = sphere.userData.markerName;
         const animationIndex = sphere.userData.animationIndex;
         const markersData = this.markersDatasets[animationIndex];
  
         if (!markersData || !markersData.data[markerName]) {
           return;
         }
  
         // Find the appropriate index in the marker data
         let closestIndex = 0;
  
         if (useFrameIndex) {
           // For standalone marker files, use frame index directly
           closestIndex = Math.min(this.frame, markersData.data[markerName].x.length - 1);
         } else {
           // For marker files with animations, find closest time
           const times = markersData.times;
         let minTimeDiff = Math.abs(times[0] - currentTime);
  
         for (let i = 1; i < times.length; i++) {
           const timeDiff = Math.abs(times[i] - currentTime);
           if (timeDiff < minTimeDiff) {
             minTimeDiff = timeDiff;
             closestIndex = i;
             }
           }
         }
  
         // Update sphere position
         const markerData = markersData.data[markerName];
         if (closestIndex < markerData.x.length) {
           const x = markerData.x[closestIndex];
           const y = markerData.y[closestIndex];
           const z = markerData.z[closestIndex];
  
           sphere.position.set(x, y, z);
  
           // Update selected marker coordinates if this is the selected marker
           if (this.selectedMarker &&
               this.selectedMarker.name === markerName &&
               this.selectedMarker.animationIndex === animationIndex) {
             this.selectedMarker.position.set(x, y, z);
           }
         }
       });
  
       // Update measurement positions if in measurement mode
       this.updateMeasurementPositions();
  
       // Re-render the scene
       if (this.renderer && this.scene && this.camera) {
         this.renderer.render(this.scene, this.camera);
       }
     },
  
     addMarkerClickListener() {
       if (!this.renderer || !this.renderer.domElement) return;
  
       // Remove existing listener if it exists
       if (this.handleMarkerClick) {
         this.renderer.domElement.removeEventListener('click', this.handleMarkerClick);
       }
  
       // Create new click handler
       this.handleMarkerClick = (event) => {
         event.preventDefault();
  
         // Calculate mouse position in normalized device coordinates
         const rect = this.renderer.domElement.getBoundingClientRect();
         const mouse = new THREE.Vector2();
         mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
         mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  
         // Create raycaster
         const raycaster = new THREE.Raycaster();
         raycaster.setFromCamera(mouse, this.camera);
  
         // Check for intersections with marker spheres
         const intersects = raycaster.intersectObjects(this.markerSpheres);
  
         if (intersects.length > 0) {
           const selectedSphere = intersects[0].object;
           const markerName = selectedSphere.userData.markerName;
  
           // Check if in measurement mode and modifier keys are pressed
           if (this.measurementMode && (event.metaKey || event.ctrlKey || event.shiftKey)) {
             // Add/remove marker from measurement
             this.addMeasurementMarker(
               markerName,
               selectedSphere.position,
               selectedSphere.userData.animationIndex
             );
           } else {
             // Normal marker selection
           this.selectedMarker = {
             name: markerName,
             position: selectedSphere.position.clone(),
                        animationIndex: selectedSphere.userData.animationIndex
         };
  
         // Optional: Highlight selected marker
           this.highlightSelectedMarker(selectedSphere);
           }
         } else {
           // Deselect if clicking empty space
           this.selectedMarker = null;
           this.clearMarkerHighlight();
         }
       };
  
       // Add click event listener
       this.renderer.domElement.addEventListener('click', this.handleMarkerClick);
     },
  
     highlightSelectedMarker(selectedSphere) {
       // Reset all marker materials first
       this.markerSpheres.forEach(sphere => {
         sphere.material.color.setHex(this.markerColor.replace('#', '0x'));
         sphere.material.opacity = 0.8;
       });
  
       // Highlight selected marker
       selectedSphere.material.color.setHex(0xffff00); // Yellow highlight
       selectedSphere.material.opacity = 1.0;
  
       // Re-render the scene
       if (this.renderer && this.scene && this.camera) {
         this.renderer.render(this.scene, this.camera);
       }
     },
  
     clearMarkerHighlight() {
       // Reset all marker materials
       this.markerSpheres.forEach(sphere => {
         const animationIndex = sphere.userData.animationIndex;
         const markerColor = this.getMarkerColor(animationIndex);
         sphere.material.color.setHex(markerColor.replace('#', '0x'));
         sphere.material.opacity = 0.8;
       });
  
       // Re-render the scene
       if (this.renderer && this.scene && this.camera) {
         this.renderer.render(this.scene, this.camera);
       }
     },
  
     updateMarkerSize(size) {
       this.markerSize = size;
  
       // Update existing sphere sizes
       this.markerSpheres.forEach(sphere => {
         if (sphere.geometry) {
           sphere.geometry.dispose();
         }
         sphere.geometry = new THREE.SphereGeometry(size / 1000, 16, 16); // Convert to meters
       });
  
       // Re-render the scene
       if (this.renderer && this.scene && this.camera) {
         this.renderer.render(this.scene, this.camera);
       }
     },
  
     clearMarkersForAnimation(animationIndex) {
       // Remove markers for specific animation
       if (this.markersDatasets[animationIndex]) {
         delete this.markersDatasets[animationIndex];
       }
  
       // Clear marker spheres for this animation
       this.markerSpheres = this.markerSpheres.filter(sphere => {
         if (sphere.userData.animationIndex === parseInt(animationIndex)) {
           this.scene.remove(sphere);
           return false;
         }
         return true;
       });
  
       // Clear selected marker if it belongs to this animation
       if (this.selectedMarker && this.selectedMarker.animationIndex === parseInt(animationIndex)) {
         this.selectedMarker = null;
       }
  
       // Re-render the scene
       if (this.renderer && this.scene && this.camera) {
         this.renderer.render(this.scene, this.camera);
       }
  
      this.showToast('success', 'Markers cleared for animation');
     },
  
     clearAllMarkers() {
       // Clear all marker datasets
       this.markersDatasets = {};
  
       // Clear all marker spheres
       this.clearMarkerSpheres();
  
       // Clear selected marker
       this.selectedMarker = null;
  
       // Clear marker time data
       this.markerTimeData = null;
  
       // Clear measurement data
       this.clearMeasurement();
  
      this.showToast('success', 'All markers cleared');
     },
  
     // Distance measurement methods
     toggleMeasurementMode() {
       this.measurementMode = !this.measurementMode;
  
       if (this.measurementMode) {
        this.showToast('info', 'Measurement mode enabled. Hold Cmd/Shift + Click on markers to measure distance.');
       } else {
        this.showToast('info', 'Measurement mode disabled.');
         this.clearMeasurement();
       }
     },
  
     clearMeasurement() {
       // Clear measurement markers
       this.measurementMarkers = [];
  
       // Remove measurement line from scene
       if (this.measurementLine) {
         this.scene.remove(this.measurementLine);
         this.measurementLine.geometry.dispose();
         this.measurementLine.material.dispose();
         this.measurementLine = null;
       }
  
       // Reset distance
       this.currentDistance = 0;
  
       // Re-render the scene
       if (this.renderer && this.scene && this.camera) {
         this.renderer.render(this.scene, this.camera);
       }
     },
  
     addMeasurementMarker(markerName, position, animationIndex) {
       // Check if this exact marker (same name and set) is already selected
       const existingIndex = this.measurementMarkers.findIndex(m =>
         m.name === markerName && m.animationIndex === animationIndex
       );

       if (existingIndex !== -1) {
         // If marker is already selected, remove it
         this.measurementMarkers.splice(existingIndex, 1);
        this.showToast('info', `Removed ${markerName} from measurement`);
       } else {
         // Add new marker
         if (this.measurementMarkers.length >= 2) {
           // Replace the first marker with the new one
           this.measurementMarkers.shift();
         }
  
         this.measurementMarkers.push({
           name: markerName,
           position: position.clone(),
           animationIndex: animationIndex
         });
  
        this.showToast('info', `Added ${markerName} to measurement`);
       }
  
       // Update measurement line and distance
       this.updateMeasurementLine();
     },
  
     updateMeasurementLine() {
       // Remove existing line
       if (this.measurementLine) {
         this.scene.remove(this.measurementLine);
         this.measurementLine.geometry.dispose();
         this.measurementLine.material.dispose();
         this.measurementLine = null;
       }
  
       // Create new line if we have exactly 2 markers
       if (this.measurementMarkers.length === 2) {
         const marker1 = this.measurementMarkers[0];
         const marker2 = this.measurementMarkers[1];
  
         // Calculate distance
         this.currentDistance = marker1.position.distanceTo(marker2.position);
  
         // Create line geometry
         const lineGeometry = new THREE.BufferGeometry().setFromPoints([
           marker1.position,
           marker2.position
         ]);
  
         // Create line material
         const lineMaterial = new THREE.LineBasicMaterial({
           color: 0x00ff00,
           linewidth: 3,
           transparent: true,
           opacity: 0.8
         });
  
         // Create line mesh
         this.measurementLine = new THREE.Line(lineGeometry, lineMaterial);
         this.measurementLine.userData = { type: 'measurement' };
  
         // Add to scene
         this.scene.add(this.measurementLine);
  
         // Re-render the scene
         if (this.renderer && this.scene && this.camera) {
           this.renderer.render(this.scene, this.camera);
         }
       } else {
         this.currentDistance = 0;
       }
     },
  
     updateMeasurementPositions() {
       if (!this.measurementMode || this.measurementMarkers.length !== 2) return;
  
       // Update marker positions in measurement array
       this.measurementMarkers.forEach((measurementMarker, index) => {
         // Find the corresponding sphere in the scene
         const sphere = this.markerSpheres.find(s =>
           s.userData.markerName === measurementMarker.name &&
           s.userData.animationIndex === measurementMarker.animationIndex
         );
  
         if (sphere) {
           this.measurementMarkers[index].position.copy(sphere.position);
         }
       });
  
       // Update the measurement line with new positions
       this.updateMeasurementLine();
     },
  
     positionCameraForMarkers() {
       if (!this.markerSpheres || this.markerSpheres.length === 0) {
         console.log('No markers to position camera for');
         return;
       }
  
       // Calculate bounding box of all markers
       const box = new THREE.Box3();
       this.markerSpheres.forEach(sphere => {
         box.expandByObject(sphere);
       });
  
       if (box.isEmpty()) {
         console.log('Marker bounding box is empty');
         return;
       }
  
       // Get the center and size of the bounding box
       const center = box.getCenter(new THREE.Vector3());
       const size = box.getSize(new THREE.Vector3());
  
       // Calculate the maximum dimension to determine camera distance
       const maxDim = Math.max(size.x, size.y, size.z);
  
       // Position camera at a comfortable distance
       const distance = maxDim * 3; // Adjust multiplier as needed
       const height = Math.max(center.y + size.y, 2); // Ensure camera is above ground
  
       // Set camera position
       this.camera.position.set(
         center.x + distance * 0.7,
         height,
         center.z + distance * 0.7
       );
  
       // Point camera at the center of the markers
       this.camera.lookAt(center);
  
       // Update camera controls target
       if (this.controls) {
         this.controls.target.copy(center);
         this.controls.update();
       }
  
       console.log(`Camera positioned for markers at distance ${distance.toFixed(2)} from center:`, center);
  
       // Render the scene
       if (this.renderer && this.scene && this.camera) {
         this.renderer.render(this.scene, this.camera);
       }
     },
  
    toggleForceVisibility(animationIndex) {
      const key = String(animationIndex);
      this.$set(this.forcesVisible, key, !this.forcesVisible[key]);
      this.forceArrows.forEach(group => {
        if (group.userData && group.userData.animationIndex === parseInt(animationIndex)) {
          group.visible = this.forcesVisible[key];
        }
      });
      this.renderer.render(this.scene, this.camera);
    },
  
    toggleMarkerVisibility(animationIndex) {
      // Ensure consistent key type (convert to string)
      const key = String(animationIndex);
      this.$set(this.markersVisible, key, !this.markersVisible[key]);
      this.markerSpheres.forEach(sphere => {
        if (sphere.userData && sphere.userData.animationIndex === parseInt(animationIndex)) {
          sphere.visible = this.markersVisible[key];
        }
      });
      this.renderer.render(this.scene, this.camera);
    },
  
  },
}
