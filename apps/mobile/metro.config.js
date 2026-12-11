const { getDefaultConfig } = require('expo/metro-config')

// Expo adds the workspace root and the workspace package directories to Metro's
// watch folders and module paths, so no overrides are set here.
module.exports = getDefaultConfig(__dirname)
