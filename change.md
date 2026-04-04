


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


