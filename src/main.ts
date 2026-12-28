import { createApp } from 'vue'
import { createRouter, createWebHashHistory } from 'vue-router'
import App from './App.vue'
import ApplyPage from './classroom/ApplyPage.vue'
import BookingList from './classroom/BookingList.vue'
import ActivityPage from './classroom/ActivityPage.vue'
import './style.css'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/classroom/apply', name: 'apply', component: ApplyPage },
    { path: '/classroom/mine', name: 'mine', component: BookingList },
    { path: '/classroom/first-review', name: 'first-review', component: BookingList },
    { path: '/classroom/final-review', name: 'final-review', component: BookingList },
    { path: '/notifications', name: 'notifications', component: ActivityPage },
    { path: '/classroom/audit', name: 'audit', component: ActivityPage },
    { path: '/maintenance', name: 'maintenance', component: () => import('./maintenance/TicketPage.vue') },
    { path: '/:pathMatch(.*)*', redirect: '/classroom/apply' },
  ],
  scrollBehavior: () => ({ top: 0 }),
})
createApp(App).use(router).mount('#app')
