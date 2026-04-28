构建 Windows 客户端 zip 前，将任意要作为「内置播放」的音频重命名为 default.mp3 并放在本目录。
pkg 会把该文件打进 dist/heehee.exe 内；首次运行时会从 exe 内解到可写目录再交给 mpv 播放。

分发时只需一个 heehee.exe（不必再带旁路 assets 文件夹）。mpv 仍需本机 PATH 或与 exe 同目录的 mpv.exe。
