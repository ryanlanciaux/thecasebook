// Search box in the left column. It filters search-index.json as you type.
(function () {
  var input = document.getElementById("q")
  var out = document.getElementById("results")
  var form = document.getElementById("search")
  if (!input || !out || !form) return
  var index = null
  var load = function () {
    if (index) return Promise.resolve(index)
    return fetch("/search-index.json").then(function (r) { return r.json() }).then(function (j) { index = j; return j })
  }
  var show = function () {
    var q = input.value.trim().toLowerCase()
    if (q === "") { out.hidden = true; out.innerHTML = ""; return }
    load().then(function (items) {
      var words = q.split(/\s+/)
      var hits = items.filter(function (item) { return words.every(function (w) { return item.text.indexOf(w) !== -1 }) })
      out.hidden = false
      out.innerHTML = ""
      var h = document.createElement("h3")
      h.textContent = hits.length + (hits.length === 1 ? " result" : " results")
      out.appendChild(h)
      var ul = document.createElement("ul")
      hits.forEach(function (item) {
        var li = document.createElement("li")
        var a = document.createElement("a")
        a.href = item.url
        a.textContent = item.title.toLowerCase()
        li.appendChild(a)
        ul.appendChild(li)
      })
      out.appendChild(ul)
    })
  }
  input.addEventListener("input", show)
  form.addEventListener("submit", function (e) { e.preventDefault(); show() })
})()
