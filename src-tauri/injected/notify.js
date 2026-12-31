(function () {
  // const { sendNotification, } = window.__TAURI__.notification;

  
  if (window.hasNotify) return;
  window.hasNotify = true;

  console.log("[QQ邮箱]", "通知模块已加载");
  
  const mailID = new Set()


  function callbackMaillist(data) {
    const maillist = data.body.list;
    const newMail = maillist[0]
    if (newMail && newMail.unread && !mailID.has(newMail.emailid)){
      console.log("[未读邮件]", newMail);
      const code = extractOTP(newMail.maildigest);
      const senderNick = newMail.senders.item[0].nick;
      mailID.add(newMail.emailid)
      // if (!code2 && code) {
      //   text += ` - Passcode: ${code}`;
      //   console.log("提取到验证码: ", code);
      // }
      window.QQ_notification(senderNick, newMail.subject + (code?` - Passcode: ${code}`:"\n\n"),()=>{
        
        // const emailItem = document.querySelector(`[data-mailid="${newMail.emailid}"]`);
        
        location.hash = `#read/${newMail.emailid}`;
        window.useEle = true;
        showAppWindow();
        document.querySelector(".new-mail-card-close-btn")?.click()
          // emailItem.click()
      })

      window.setTrayIcon("open");
      // 任务栏强调闪烁
      appWindow.requestUserAttention("Critical");
    }else {
      console.log("[暂不处理]");
    }
  }

  const TARGET = "/list/maillist";

  // 劫持 XMLHttpRequest
  const OriginalXHR = window.XMLHttpRequest;
  window.XMLHttpRequest = function () {
    const xhr = new OriginalXHR();
    const originalOpen = xhr.open;
    const originalSend = xhr.send;

    xhr.open = function (method, url) {
      this._monitorUrl = url;
      if (url.includes(TARGET)) {
        console.log("[XHR 请求]", method, url);
        window.useEle = false;
      }
      return originalOpen.apply(this, arguments);
    };

    xhr.send = function (_body) {
      if (this._monitorUrl && this._monitorUrl.includes(TARGET)) {
        this.addEventListener('load', function() {
          
          // responseType 为 "json" 时，this.response 就是解析后的对象
          if (this.responseType === 'json') {
              console.log('[XHR JSON 响应]');
              callbackMaillist(this.response)
          } else {
              // 兼容其他情况
              console.log('[XHR 原始响应]');
          }
      });
      }
      return originalSend.apply(this, arguments);
    };

    return xhr;
  };

  // 要监听的目标元素
  const targetNode = document.querySelector(".xmail-page-root");

  // 配置选项：监听子元素的新增、删除和属性变化
  const config = {
    childList: true, // 监听直接子节点的增删
    subtree: false, // 监听所有后代节点的变化（若需要监听深层子元素）
  };

  let hasLoaded = false;

  const listen = window.__TAURI__.event.listen;
  const invoke = window.__TAURI__.core.invoke;
  const notifyCallbackMap = {};

  // 监听通知回调
  listen("notify-activated", (event) => {
    notifyCallbackMap[event.payload] && notifyCallbackMap[event.payload]();
  });

  // 基础通知
  window.QQ_notification = async (title, text, callback = () => {}) => {
    const id = nanoid();
    notifyCallbackMap[id] = callback;

    await invoke("plugin:qqmail|notification", {
      title: title,
      text: text,
      id: id,
    });
  };

  const numObserver = new MutationObserver((mutations) => {
    mutations.forEach((mutation) => {
      // 监听文本内容变化
      if (mutation.type === "characterData") {
        const text = mutation.target.textContent;
        window.setTrayTooltip(text + " 条未读邮件");
      }
    });
  });

  // 回调函数：当收件箱菜单发生变化时执行
  const inboxCallback = function (mutationsList) {
    for (const mutation of mutationsList) {
      // 添加元素
      if (mutation.type === "childList" && mutation.addedNodes.length > 0) {
        mutation.addedNodes.forEach((node) => {
          if (node.nodeType === Node.ELEMENT_NODE) {
            const element = node;
            if (element.classList.contains("sidebar-menu-total")) {
              // console.log('添加未读邮箱计数:', element);
              window.setTrayIcon("open");
              numObserver.observe(element.firstChild, {
                characterData: true, // 监听文本节点内容变化
              });
              console.log("开始监听邮件计数器");
              window.setTrayTooltip(element.innerText + " 条未读邮件");
            }
          }
        });
      }
      // 删除元素
      if (mutation.type === "childList" && mutation.removedNodes.length > 0) {
        mutation.removedNodes.forEach((node) => {
          if (node.nodeType === Node.ELEMENT_NODE) {
            const element = node;
            if (element.classList.contains("sidebar-menu-total")) {
              // console.log('移除未读邮箱计数:', element);
              numObserver.disconnect();
              console.log("停止监听邮箱计数器");
              // 重置托盘图标
              window.setTrayTooltip();
              window.setTrayIcon("loaded");
            }
          }
        });
      }
    }
  };

  // 回调函数：当主页面加载变化发生时执行
  const callback = function (mutationsList) {
    for (const mutation of mutationsList) {
      // 1. 处理新增的节点
      if (mutation.type === "childList" && mutation.addedNodes.length > 0) {
        mutation.addedNodes.forEach((node) => {
          if (node.nodeType === Node.ELEMENT_NODE) {
            const element = node;
            if (!hasLoaded && element.classList.contains("frame-body")) {
              console.log("主页面加载完毕");
              hasLoaded = true;

              // 给顶部栏设置成可拖拽
              document.querySelector(".frame-header").setAttribute("data-tauri-drag-region", "");
              // 捕获收件箱菜单
              const inboxMenu = element.querySelector(".sidebar-menu-content");
              const observer = new MutationObserver(inboxCallback);
              observer.observe(inboxMenu, config);
              console.log("开始监听收件箱菜单");

              const emailNum = inboxMenu.querySelector(".sidebar-menu-total");
              if (emailNum) {
                window.setTrayIcon("open");
                numObserver.observe(emailNum.firstChild, {
                  characterData: true, // 监听文本节点内容变化
                });
                console.log("开始监听邮件计数器");
                window.setTrayTooltip(emailNum.innerText + " 条未读邮件");
              } else {
                window.setTrayIcon("loaded");
                window.setTrayTooltip();
              }
            }
            // 分别检查是否包含两个类
            if (
              window.useEle &&
              element.classList.contains("xmail-page-new-mail-card") &&
              element.classList.contains("new-mail-card-show")
            ) {
              console.log("邮箱通知元素:", element);
              const infoNameElement = element.querySelector(".new-mail-card-info-name");
              const infoTitleElement = element.querySelector(".new-mail-card-info-title");
              const infoName = infoNameElement.textContent;
              const infoTitle = infoTitleElement.textContent;
              QQ_notification(infoName, infoTitle, () => {
                element.click();
                showAppWindow();
              });

              window.setTrayIcon("open");
              // 任务栏强调闪烁
              appWindow.requestUserAttention("Critical");
            }
          }
          // 可以在这里对新加入的节点做额外处理
        });
      }
    }
  };

  if (targetNode) {
    // 创建观察者实例并开始监听
    const observer = new MutationObserver(callback);
    observer.observe(targetNode, config);
    console.log("开始监听全局加载节点");

    // 如果需要停止监听
    // observer.disconnect();
    return;
  } else {
    console.log("未找到邮箱挂载节点");
  }

  const loginHeader = document.querySelector(".login-page-header");
  if (loginHeader) {
    showAppWindow();
    return loginHeader.setAttribute("data-tauri-drag-region", "");
  }
  const accountsHeader = document.querySelector(".accounts-list-page-header");
  if (accountsHeader) {
    showAppWindow();
    return accountsHeader.setAttribute("data-tauri-drag-region", "");
  }
})();
