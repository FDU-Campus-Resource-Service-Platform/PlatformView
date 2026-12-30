<script setup lang="ts">
import { ref } from 'vue'
import { ArrowRight, Eye, EyeOff, Landmark, LockKeyhole, UserRound } from '@lucide/vue'
import { errorMessage, login, loginMessage } from './api'

const name = ref('')
const password = ref('')
const visible = ref(false)
const busy = ref(false)

async function submit() {
  if (busy.value || !name.value.trim() || !password.value) return
  loginMessage.value = ''
  busy.value = true
  try { await login(name.value.trim(), password.value) }
  catch (error) { loginMessage.value = errorMessage(error) }
  finally { busy.value = false }
}
</script>

<template>
  <main class="login">
    <section class="photo">
      <div class="brand"><Landmark :size="34" />校园资源服务平台</div>
      <div class="caption">
        <span>复旦大学</span>
        <h1>校园空间服务</h1>
        <p>预约教室、提交报修，随时查看办理进度。</p>
      </div>
    </section>
    <section class="credentials">
      <form class="signin" @submit.prevent="submit">
        <h2>账号登录</h2>
        <p>请使用校园资源服务平台账号登录</p>
        <label for="account">账号</label>
        <div class="icon-field">
          <UserRound />
          <input id="account" v-model="name" autocomplete="username" placeholder="请输入用户名" required maxlength="64" />
        </div>
        <label for="password">密码</label>
        <div class="icon-field">
          <LockKeyhole />
          <input id="password" v-model="password" autocomplete="current-password"
            :type="visible ? 'text' : 'password'" placeholder="请输入密码" required maxlength="128" />
          <button type="button" :aria-label="visible ? '隐藏密码' : '显示密码'" @click="visible = !visible">
            <EyeOff v-if="visible" /><Eye v-else />
          </button>
        </div>
        <p v-if="loginMessage" class="error" role="alert">{{ loginMessage }}</p>
        <button class="primary submit" :disabled="busy || !name.trim() || !password">
          {{ busy ? '正在登录…' : '登录' }}<ArrowRight :size="19" />
        </button>
      </form>
    </section>
  </main>
</template>

<style scoped>
.login { display:grid; min-height:100svh; grid-template-columns:55% 1fr; background:white }
.photo { display:flex; flex-direction:column; justify-content:space-between; padding:6% 9% 12%; color:white;
  background: linear-gradient(180deg, #071e3e9e, transparent 35%, #07162625 53%, #071c38eb), url('/classroom.jpg') 49% center / cover }
.brand { color:white; font-size:20px }
.caption span { font-size:17px; letter-spacing:.16em; display:flex; align-items:center; gap:14px }
.caption span::before { content:''; width:32px; height:2px; background:#ffcd86 }
h1 { margin:16px 0 12px; font-size:clamp(46px,4.6vw,74px); letter-spacing:.06em; line-height:1.15 }
.caption p { color:#ffffffdc; font-size:17px; margin:0 }
.credentials { display:grid; place-items:center; padding:48px }
.signin { width:min(100%,380px) }
h2 { font-size:32px; margin:0 0 10px; letter-spacing:.02em }
.signin > p:not(.error) { margin:0 0 40px; color:var(--muted); font-size:15px }
label { margin:22px 0 9px; display:block }
.icon-field { display:flex; align-items:center; border:1px solid var(--line); border-radius:10px; padding:0 15px; gap:12px; color:#76869b }
.icon-field:focus-within { border-color:var(--blue); box-shadow:0 0 0 3px #185bb610 }
.icon-field input { flex:1; width:0; border:0; outline:none; padding:0; height:50px; box-shadow:none }
.icon-field svg { width:19px; flex-shrink:0 }
.icon-field button { padding:6px 0; color:inherit }
.submit { width:100%; height:50px; margin-top:32px; font-size:16px }
.submit:disabled { background:#2259a6; opacity:1 }
@media(max-width:760px) {
  .login { grid-template-columns:1fr; grid-template-rows: minmax(208px,32svh) auto }
  .photo { padding:24px 7%; background-position:center 57% }
  .brand { font-size:16px }
  .caption span,.caption p { display:none }
  h1 { margin:0; font-size:36px }
  .credentials { padding:36px 7%; align-items:start }
  h2 { font-size:26px }
  .signin > p:not(.error) { margin-bottom:26px }
}
</style>
