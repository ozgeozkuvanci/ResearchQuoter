; The app used to be called "Research Workspace". Its shortcuts are now named "Cite & Write", so an
; update removes the old ones instead of leaving two. (productName, the program folder and the data
; folder keep the old name so existing installs and their data carry on unchanged.)
!macro customInstall
  Delete "$DESKTOP\Research Workspace.lnk"
  Delete "$SMPROGRAMS\Research Workspace.lnk"
!macroend
