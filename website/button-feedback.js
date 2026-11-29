/* Capture button activation before feature handlers replace their controls. */
(function(){
  "use strict";
  if(window.__vocabButtonFeedbackInstalled)return;
  window.__vocabButtonFeedbackInstalled=true;
  document.addEventListener("click",function(event){
    const button=event.target&&event.target.closest?event.target.closest("button"):null;
    if(!button||button.disabled)return;
    button.classList.remove("is-clicked");
    void button.offsetWidth;
    button.classList.add("is-clicked");
    window.setTimeout(function(){button.classList.remove("is-clicked")},420);
  },true);
})();
