import axios from 'axios'

// In production, use the deployed service; in development, use the proxy (configured in vue.config.js)
export const smplServiceUrl = process.env.NODE_ENV === 'production'
  ? 'https://opencap-visualizer-smpl-service.onrender.com'
  : ''

export const smplAxios = axios.create({
  baseURL: smplServiceUrl,
})

// SMPL kinematic tree edges (child-parent pairs) for skeleton rendering
export const SMPL_SKELETON_EDGES = [
  [0, 1],
  [1, 2],
  [2, 3],
  [0, 4],
  [4, 5],
  [5, 6],
  [0, 7],
  [7, 8],
  [8, 9],
  [9, 10],
  [8, 11],
  [11, 12],
  [12, 13],
  [8, 14],
  [14, 15],
  [15, 16],
  [0, 17],
  [17, 18],
  [18, 19],
  [19, 20],
  [20, 21],
  [21, 22],
  [19, 23],
]
