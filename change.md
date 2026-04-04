


- 系统配置 , 全屏页面,正经的菜单。整个页面风格调整一下吧。 科技风。
- 终端内一些快捷键  上按键可以自动选择上一条执行过的命令，再按就是上上次，一直到记忆第一条，按下键，现状按上一步显示【 ^[[A】再按回车执行的确实是上次输入的命令。
- 新建终端如果工作空间不存在可自动创建，如果创建失败报错。 启动后执行命令 ，添加一些默认的推荐命令，比如codex开发，配置如``echo "终端名称" ; codex -a never -s danger-full-access``;
- url地址加一个前缀.比如: http://127.0.0.1:3001/remote/......
- http://127.0.0.1:3001/?username=admin&password=changeme123%21  密码直接出现在url里面了，不允许，不安全。
- 终端tab键 和本地terminal tab键一样效果，补充推荐输入
- 实现和iterm一样的，记录历史输入，然后再terminl里面推荐输入。 
- admin的权限全部提供，不可配置，可同时选择多个用户。
- 用户配置是管理用户，一个列表页面，内可编辑、删除、新增，admin不可编辑
- 我的信息，编辑当前登录用户信息，包括修改密码。
- 密码要求，字母、数字、特殊符号组成，最短8位，用户第一次登录必须要修改密码。
- 编译打包脚本，要求编译版本，mac intel,mac arm, linux x86、linux arm 版本。
- 登录报错,启动执行命令，这个应该有权限才对呢，看看什么问题。
````
printf "remote开发助手"
codex login --device-auth
xiongzhhoudeMac-Studio% printf "remote开发助手"
remote开发助手%                                                                                                                                               
xiongzhhoudeMac-Studio% codex login --device-auth
zsh: operation not permitted: codex
xiongzhhoudeMac-Studio% 
```





- tmux 已可用 · 工作目录 /Users/jgdt · code-server 已就绪。 这些字都不要了。
- 终端会话列表，双击 ，右键可配置、结束、删除（运行时不能删除），这几个按钮就可以去掉了，列表更紧凑一点。DETACHED EXITED，状态用指示灯svg图标表示，图标弄好看一点。
- 如果这个终端的任务是开发一个服务，那还可以配置
- 弹窗都要用前端写的漂亮一点的弹窗，不要用那个丑丑的弹窗。
- 终端会话,列表可搜索，可拖拉排序。



- UI换成Tailwind UI / Headless UI吧，用户列表及管理页面重构。
- 终端会话 不能重名，如果有已有重名的清理掉。
- 命令输入到一半按左键返回有bug,输出入``xiongzhhoudeMac-Studio% echo ""^[[D^[[D```
- 向下到最后一条的时候bb
```bash
xiongzhhoudeMac-Studio% ls
ls
xiongzhhoudeMac-Studio% abc
abc
zsh: command not found: abc
xiongzhhoudeMac-Studio% 中国
中国
zsh: command not found: 中国
xiongzhhoudeMac-Studio% 中中^[[B^[[B

xiongzhhoudeMac-Studio% 

```
- 终端会话列表里面。单个终端宽了溢出文字了。
- 结束的时候为什么还要输入内容，直接结束就好了，不用确认。
- 系统配置添加审计功能。


- 推荐工具 Codex 登录 去掉
- 已经链接的session要放前面
- 运行模式就是开发工具兼容模式，工作目录受限不要。运行模式这个选项也不要在页面上显示了。
- 终端列表：每个会话左边是这个会话的状态，绿色联通，灰色断开、其他黄色（比如链接中）工作区标签 不要了，需重开标签也不要了。
- 修复：favicon.ico:1  GET http://127.0.0.1:3001/favicon.ico 404 (Not Found)
- 终端会话打开的排列到前面，报备打开一次排列顺序变更
- 用户管理，用户列表（分页、默认10），然后点击弹窗编辑、删除、新增用户
- 权限配置，下拉选择用户框小一点，可以输入搜索。 
- 终端访问授权，可以一键全选权限，也可以一键单独选择一个 会话的所有权限
- 系统配置 的菜单写的不好，要一个清爽科技的风格。



结合我前面的开发，总结一下 skill small-project-delivery  是否可优化，另外对未来开发类似的项目提供建议.写到advice-yyyymmdd.md 






-  类似这种弹窗都替换掉，似乎不需要输入内容啊。弹窗如下
```
System Dialog
提示
Please detach from the terminal before editing its config

输入内容
```

- 终端模式、文件模式 按钮左边增加一个按钮，vscode打开，点击后vscode打开当前工作区的【工作目录】

- 上传下载功能，在终端支持上传下载功能.
  1. 上传  输入`u`回车弹窗选择文件确认上传，也可以直接选择文件上传到当前目录.
  2. 下载 输入`d filename` 或者 `d path` 回车下载文件夹或者文件到默认目录.

- 实现代理功能，服务端开发服务，比如  http://127.0.0.1:9001/hello/ ，可在终端会话内配置代理端口和路径，转发数据到其他开发的服务。这样 http://127.0.0.1:3001/remote/ ->  http://127.0.0.1:9001/hello/


