import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { ForgotPage } from './auth/ForgotPage'
import { PendingPage } from './auth/PendingPage'
import { RegisterPage } from './auth/RegisterPage'
import { ResetPage } from './auth/ResetPage'
import { SignInPage } from './auth/SignInPage'
import { I18nProvider } from './i18n/I18nProvider'
import { AdminPage } from './pages/AdminPage'
import { SystemUpdatePage } from './pages/SystemUpdatePage'
import { AlbumPage } from './pages/AlbumPage'
import { AlbumsPage } from './pages/AlbumsPage'
import { DuplicatesPage, LargestPage } from './pages/CleanupPages'
import { ExploreFilterPage } from './pages/ExploreFilterPage'
import { ExplorePage } from './pages/ExplorePage'
import { FilesPage } from './pages/FilesPage'
import { FavoritesPage, HiddenPage, LibraryPage } from './pages/LibraryPages'
import { PhotosPage } from './pages/PhotosPage'
import { PublicSharePage } from './pages/PublicSharePage'
import { ChatAppsPage } from './pages/ChatAppsPage'
import { ConnectChatPage } from './pages/ConnectChatPage'
import { DevicesPage } from './pages/DevicesPage'
import { MediaPage } from './pages/MediaPage'
import { ReceivedFolderPage } from './pages/ReceivedFolderPage'
import { SettingsPage } from './pages/SettingsPage'
import { SharedPage } from './pages/SharedPage'
import { StoragePage } from './pages/StoragePage'
import { TrashPage } from './pages/TrashPage'
import { DriveGate } from './session/DriveGate'
import { SessionProvider } from './session/SessionProvider'
import { AppShell } from './shell/AppShell'
import { landingPath } from './shell/mode'
import { RequireAuth } from './shell/RequireAuth'
import { ThemeProvider } from './theme/ThemeProvider'
import { ToastProvider } from './toast/ToastProvider'

/** `/` and unknown addresses: behind sign-in, so that the last screen is the one of the account that is there. */
function Start() {
  return <Navigate to={landingPath()} replace />
}

export function App() {
  return (
    <ThemeProvider>
      <I18nProvider>
        <BrowserRouter>
          <SessionProvider>
            <ToastProvider>
            <DriveGate>
            <Routes>
              <Route path="/signin" element={<SignInPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/forgot" element={<ForgotPage />} />
              <Route path="/reset/:token" element={<ResetPage />} />
              <Route path="/pending" element={<PendingPage />} />
              <Route path="/s/:token/:folderId?" element={<PublicSharePage />} />
              <Route element={<RequireAuth />}>
                <Route element={<AppShell />}>
                  <Route path="/files/:folderId?" element={<FilesPage />} />
                  <Route path="/photos" element={<PhotosPage />} />
                  <Route path="/photos/albums" element={<AlbumsPage />} />
                  <Route path="/photos/albums/:id" element={<AlbumPage />} />
                  <Route path="/photos/explore" element={<ExplorePage />} />
                  <Route path="/photos/explore/:kind/:name?" element={<ExploreFilterPage />} />
                  <Route path="/photos/library" element={<LibraryPage />} />
                  <Route path="/photos/library/favorites" element={<FavoritesPage />} />
                  <Route path="/photos/library/hidden" element={<HiddenPage />} />
                  <Route path="/photos/library/duplicates" element={<DuplicatesPage />} />
                  <Route path="/photos/library/largest" element={<LargestPage />} />
                  <Route path="/shared" element={<SharedPage />} />
                  <Route path="/shared/with/:shareId/:folderId?" element={<ReceivedFolderPage />} />
                  <Route path="/trash" element={<TrashPage />} />
                  <Route path="/storage" element={<StoragePage />} />
                  <Route path="/settings" element={<SettingsPage />} />
                  <Route path="/settings/chat" element={<ChatAppsPage />} />
                  <Route path="/settings/chat/:app" element={<ConnectChatPage />} />
                  <Route path="/settings/devices" element={<DevicesPage />} />
                  <Route path="/settings/media" element={<MediaPage />} />
                  <Route path="/update" element={<SystemUpdatePage />} />
                  <Route path="/admin" element={<AdminPage />} />
                </Route>
                <Route path="*" element={<Start />} />
              </Route>
            </Routes>
            </DriveGate>
            </ToastProvider>
          </SessionProvider>
        </BrowserRouter>
      </I18nProvider>
    </ThemeProvider>
  )
}
