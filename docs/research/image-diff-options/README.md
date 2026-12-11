# Image previews in a Change's diff: options (#2840)

Paper page: "Changes · image previews · options · #2840" in the Argo file.

- `A · Two-up · light.png`: side by side, a thin danger or success edge with the Comparison name above, and the sizes under each image. SVG uses an icon pair in the file header.
- `B · Quiet tiles · light.png`: rounded neutral tiles with a caption line under each (source on the left, sizes on the right). SVG uses an Image | Lines segmented control. The images stack on a phone.
- `A and B · dark.png`: Modified in dark mode, on desktop and iOS.

States, in order: Modified, Added, Removed, SVG drawn, SVG lines, Too large or won't decode.

## References looked at

- GitHub commit view, 2-up: https://github.com/user-attachments/assets/38d6687f-e197-4fe1-baeb-41902cd5e81e. "Deleted" and "Added" labels, red and green edges, checkerboard, "W: 512px | H: 512px".
- GitHub docs, 2-up: https://github.github.com/docs-ghes-2.20/assets/images/help/repository/images-2up-view.png
- GitHub SVG rich/source toggle (2014): https://github.blog/wp-content/uploads/2014/10/76da64c0-4b49-11e4-9456-4ee665a25f7b.gif. An icon pair in the file header.
- GitHub Desktop: https://github.com/user-attachments/assets/3b767b0b-25c6-45fe-8b71-c8ab2b696bd7. "W: 800px | H: 600px | Size: 46 KiB" under each image.
- GitLab MR: https://gitlab.com/-/project/278964/uploads/bcc45c22fba80081273e23741f3fde3b/image.png. "1.29 MiB | W: 860 | H: 840".
- Fork: https://fork.dev/blog/posts/forkwin-1.38/swipe-image-diff.gif. "Old" and "New" labels, with the size in brackets.
- Kaleidoscope image settings: https://framerusercontent.com/images/12DTGBz46tAS3Hx6zS8qnn7GgMY.png. Checker or solid backdrop.

Every tool puts the sizes in one grey line under each image. Old is red and new is green everywhere, except Kaleidoscope.
