import React, { useState, useEffect, useCallback } from 'react';
import { useLocation, Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useThemeMode } from '../../context/ThemeModeContext';
import { api } from '../../services/api';
import { getSocket } from '../../services/socket';
import { NotificationItem } from '../../types/domain';
import { canScanAttendance, hasAnyRole, ROLE_GROUPS } from '../../utils/permissions';
import { GlobalNavBar } from './GlobalNavBar';
import {
  AppBar,
  Box,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  Toolbar,
  Typography,
  Button,
  Menu,
  MenuItem,
  Badge,
  Container,
  Tooltip,
} from '@mui/material';
import {
  Menu as MenuIcon,
  Close as CloseIcon,
  Notifications as NotificationIcon,
  Logout as LogoutIcon,
  LightMode as LightModeIcon,
  DarkMode as DarkModeIcon,
} from '@mui/icons-material';
import { colors, navHeights, radii, type as type_ } from '../../theme/tokens';

interface NavLink {
  /** Stable key because multiple sections share the translated label "Dashboard". */
  key: string;
  text: string;
  path: string;
}

const NOTIFICATIONS_PER_PAGE = 5;

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, logout } = useAuth();
  const { mode, toggleTheme } = useThemeMode();
  const location = useLocation();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [accountAnchor, setAccountAnchor] = useState<null | HTMLElement>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notiAnchor, setNotiAnchor] = useState<null | HTMLElement>(null);
  const [notificationPage, setNotificationPage] = useState(1);
  const [totalNotifications, setTotalNotifications] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);

  const fetchNotifications = useCallback(async (page = 1) => {
    try {
      const res = await api.get(
        `/users/notifications?page=${page}&limit=${NOTIFICATIONS_PER_PAGE}`
      );
      const { notifications: items, total, unread } = res.data.data;

      setNotifications((prev) => {
        if (page === 1) return items;
        const seen = new Set(prev.map((n) => n.id));
        return [...prev, ...items.filter((n: NotificationItem) => !seen.has(n.id))];
      });
      setTotalNotifications(total ?? 0);
      setUnreadCount(unread ?? 0);
      setNotificationPage(page);
    } catch (err) {
      console.error('Failed to fetch notifications', err);
    }
  }, []);

  useEffect(() => {
    if (!user) return;

    fetchNotifications(1);

    const socket = getSocket();
    const handleNewNotification = (notification: NotificationItem) => {
      setNotifications((prev) => [notification, ...prev]);
      setTotalNotifications((prev) => prev + 1);
      setUnreadCount((prev) => prev + 1);
    };
    const handleReconnect = () => fetchNotifications(1);

    socket.on('notification:new', handleNewNotification);
    socket.on('connect', handleReconnect);

    return () => {
      socket.off('notification:new', handleNewNotification);
      socket.off('connect', handleReconnect);
    };
  }, [user, fetchNotifications]);

  // Close the mobile tray on route change so a link tap reveals the target page.
  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const handleMarkAsRead = async (id: string) => {
    const target = notifications.find((n) => n.id === id);
    if (!target || target.read) return;
    try {
      await api.put(`/users/notifications/${id}/read`);
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
      setUnreadCount((prev) => Math.max(0, prev - 1));
    } catch (err) {
      console.error('Failed to mark notification as read', err);
    }
  };

  const handleMarkAllAsRead = async () => {
    try {
      await api.put('/users/notifications/read-all');
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnreadCount(0);
    } catch (err) {
      console.error('Failed to mark all notifications as read', err);
    }
  };

  const getNavLinks = (): NavLink[] => {
    const links: NavLink[] = [
      { key: 'events', text: 'All Events', path: '/events' },
      { key: 'clubs', text: 'Departments', path: '/clubs' },
    ];

    if (hasAnyRole(user, ROLE_GROUPS.studentPages)) {
      links.push(
        { key: 'student-home', text: 'Dashboard', path: '/student-dashboard' },
        { key: 'student-registrations', text: 'Registrations', path: '/student-registrations' },
        { key: 'student-ods', text: 'My OD Letters', path: '/student-ods' }
      );
    }

    if (hasAnyRole(user, ROLE_GROUPS.organizerPages)) {
      links.push(
        { key: 'organizer', text: 'Organizer', path: '/organizer-dashboard' },
        { key: 'create-event', text: 'Create Event', path: '/create-event' }
      );
    }

    if (hasAnyRole(user, ROLE_GROUPS.approverPages)) {
      links.push({ key: 'approvals', text: 'Approvals', path: '/faculty-dashboard' });
    }

    if (canScanAttendance(user)) {
      links.push({ key: 'scanner', text: 'Scanner', path: '/volunteer-scanner' });
    }

    if (hasAnyRole(user, ROLE_GROUPS.adminPages)) {
      links.push({ key: 'admin', text: 'Admin', path: '/admin-dashboard' });
    }

    return links;
  };

  const navLinks = getNavLinks();
  const isActive = (path: string) => location.pathname.startsWith(path);
  const activeLink = navLinks.find((l) => isActive(l.path));
  const sectionTitle = location.pathname.startsWith('/profile')
    ? 'Profile'
    : location.pathname.startsWith('/organizer/events')
      ? 'Organizer'
      : (activeLink?.text ?? 'Dashboard');

  const initials = user?.name ? user.name.charAt(0).toUpperCase() : '?';

  const accountActions = (
    <>
      <Tooltip title={mode === 'dark' ? 'Light appearance' : 'Dark appearance'}>
        <IconButton
          size="small"
          onClick={toggleTheme}
          sx={{ color: colors.onDark }}
          aria-label={mode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
        >
          {mode === 'dark' ? (
            <LightModeIcon sx={{ fontSize: 18 }} />
          ) : (
            <DarkModeIcon sx={{ fontSize: 18 }} />
          )}
        </IconButton>
      </Tooltip>

      <Tooltip title="Notifications">
        <IconButton
          size="small"
          onClick={(e) => setNotiAnchor(e.currentTarget)}
          sx={{ color: colors.onDark }}
          aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
        >
          <Badge
            badgeContent={unreadCount}
            color="error"
            sx={{ '& .MuiBadge-badge': { ...type_.microLegal, height: 15, minWidth: 15 } }}
          >
            <NotificationIcon sx={{ fontSize: 18 }} />
          </Badge>
        </IconButton>
      </Tooltip>
    </>
  );

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default' }}>
      <GlobalNavBar
        brandTo="/events"
        maxWidth="xl"
        position="fixed"
        zIndex={(theme) => theme.zIndex.appBar + 1}
        leftSlot={
          <IconButton
            size="small"
            edge="start"
            onClick={() => setMobileOpen((open) => !open)}
            sx={{ color: colors.onDark, display: { md: 'none' } }}
            aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
          >
            {mobileOpen ? <CloseIcon sx={{ fontSize: 18 }} /> : <MenuIcon sx={{ fontSize: 18 }} />}
          </IconButton>
        }
        rightSlot={
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
            {accountActions}
            <IconButton
              size="small"
              onClick={(e) => setAccountAnchor(e.currentTarget)}
              aria-label="Account menu"
              aria-haspopup="menu"
              aria-expanded={Boolean(accountAnchor)}
              sx={{ p: 0, ml: 0.5 }}
            >
              <Box
                sx={{
                  width: 24,
                  height: 24,
                  borderRadius: radii.pill,
                  bgcolor: 'primary.main',
                  color: colors.onPrimary,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  ...type_.microLegal,
                  fontWeight: 600,
                }}
              >
                {initials}
              </Box>
            </IconButton>
          </Box>
        }
      />

      <Menu
        anchorEl={accountAnchor}
        open={Boolean(accountAnchor)}
        onClose={() => setAccountAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{ paper: { sx: { minWidth: 220, mt: 1 } } }}
      >
        <Box sx={{ px: 2, py: 1.5 }}>
          <Typography sx={{ ...type_.bodyStrong }} noWrap>
            {user?.name}
          </Typography>
          <Typography sx={{ ...type_.finePrint }} color="text.secondary" noWrap>
            {user?.role}
          </Typography>
        </Box>
        <Divider />
        <MenuItem component={Link} to="/profile" onClick={() => setAccountAnchor(null)}>
          Profile
        </MenuItem>
        <MenuItem
          onClick={() => {
            setAccountAnchor(null);
            logout();
          }}
        >
          <LogoutIcon sx={{ fontSize: 18, mr: 1 }} />
          Logout
        </MenuItem>
      </Menu>

      <AppBar position="fixed" sx={{ top: navHeights.global }}>
        <Container maxWidth="xl">
          <Toolbar disableGutters sx={{ gap: 3 }}>
            <Typography sx={{ ...type_.tagline, fontSize: 17, whiteSpace: 'nowrap' }}>
              {sectionTitle}
            </Typography>

            <Box
              component="nav"
              sx={{
                display: { xs: 'none', md: 'flex' },
                alignItems: 'center',
                gap: 2.5,
                flexGrow: 1,
                overflowX: 'auto',
              }}
            >
              {navLinks.map((link) => (
                <Typography
                  key={link.key}
                  component={Link}
                  to={link.path}
                  sx={{
                    ...type_.buttonUtility,
                    whiteSpace: 'nowrap',
                    textDecoration: 'none',
                    color: isActive(link.path) ? 'text.primary' : 'text.secondary',
                    fontWeight: isActive(link.path) ? 600 : 400,
                    '&:hover': { color: 'text.primary' },
                  }}
                >
                  {link.text}
                </Typography>
              ))}
            </Box>

            <Box sx={{ flexGrow: { xs: 1, md: 0 } }} />

            <Button
              component={Link}
              to="/profile"
              size="small"
              variant={isActive('/profile') ? 'contained' : 'outlined'}
              sx={{ whiteSpace: 'nowrap' }}
            >
              Profile
            </Button>
          </Toolbar>
        </Container>
      </AppBar>

      <Drawer
        anchor="left"
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        ModalProps={{ keepMounted: true }}
        sx={{
          display: { md: 'none' },
          '& .MuiDrawer-paper': { width: 280, boxSizing: 'border-box' },
        }}
      >
        <Box sx={{ p: 3, display: 'flex', flexDirection: 'column', height: '100%' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 3 }}>
            <Box
              sx={{
                width: 40,
                height: 40,
                borderRadius: radii.pill,
                bgcolor: 'primary.main',
                color: colors.onPrimary,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                ...type_.bodyStrong,
              }}
            >
              {initials}
            </Box>
            <Box sx={{ overflow: 'hidden' }}>
              <Typography sx={{ ...type_.bodyStrong }} noWrap>
                {user?.name}
              </Typography>
              <Typography sx={{ ...type_.finePrint }} color="text.secondary" noWrap>
                {user?.role}
              </Typography>
            </Box>
          </Box>

          <Divider sx={{ mb: 2 }} />

          <List sx={{ flexGrow: 1, p: 0 }}>
            {navLinks.map((link) => (
              <ListItem key={link.key} disablePadding>
                <ListItemButton
                  component={Link}
                  to={link.path}
                  onClick={() => setMobileOpen(false)}
                  sx={{ px: 1.5, py: 1.25 }}
                >
                  <ListItemText
                    primary={link.text}
                    primaryTypographyProps={{
                      ...type_.body,
                      fontWeight: isActive(link.path) ? 600 : 400,
                      color: isActive(link.path) ? 'primary.main' : 'text.primary',
                    }}
                  />
                </ListItemButton>
              </ListItem>
            ))}
          </List>

          <Button
            fullWidth
            variant="outlined"
            startIcon={<LogoutIcon />}
            onClick={() => {
              setMobileOpen(false);
              logout();
            }}
          >
            Logout
          </Button>
        </Box>
      </Drawer>

      <Menu
        anchorEl={notiAnchor}
        open={Boolean(notiAnchor)}
        onClose={() => setNotiAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{ paper: { sx: { width: 340, maxHeight: 440, mt: 1 } } }}
      >
        <Box
          sx={{
            px: 2,
            py: 1.5,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <Typography sx={{ ...type_.captionStrong }}>Notifications</Typography>
          {unreadCount > 0 && (
            <Button size="small" onClick={handleMarkAllAsRead} sx={{ p: 0, minWidth: 0 }}>
              Mark all read
            </Button>
          )}
        </Box>
        <Divider />

        {notifications.length === 0 ? (
          <Box sx={{ px: 2, py: 3 }}>
            <Typography sx={{ ...type_.caption }} color="text.secondary">
              Nothing yet. Registrations, payment decisions and OD letters will appear here.
            </Typography>
          </Box>
        ) : (
          notifications.map((n) => (
            <MenuItem
              key={n.id}
              onClick={() => handleMarkAsRead(n.id)}
              sx={{
                whiteSpace: 'normal',
                alignItems: 'flex-start',
                py: 1.5,
                borderLeft: '2px solid',
                borderLeftColor: n.read ? 'transparent' : 'primary.main',
              }}
            >
              <Box>
                <Typography sx={{ ...type_.captionStrong, fontWeight: n.read ? 400 : 600 }}>
                  {n.title}
                </Typography>
                <Typography sx={{ ...type_.caption, mt: 0.5 }} color="text.secondary">
                  {n.message}
                </Typography>
                <Typography sx={{ ...type_.microLegal, mt: 0.75 }} color="text.secondary">
                  {new Date(n.createdAt).toLocaleString()}
                </Typography>
              </Box>
            </MenuItem>
          ))
        )}

        {notifications.length < totalNotifications && (
          <>
            <Divider />
            <Box sx={{ p: 1, display: 'flex', justifyContent: 'center' }}>
              <Button size="small" onClick={() => fetchNotifications(notificationPage + 1)}>
                Load more
              </Button>
            </Box>
          </>
        )}
      </Menu>

      <Box
        component="main"
        sx={{
          pt: `${navHeights.global + navHeights.sub}px`,
          pb: { xs: 6, md: 10 },
          minHeight: '100vh',
        }}
      >
        <Container maxWidth="xl" sx={{ pt: { xs: 3, md: 5 } }}>
          {children}
        </Container>
      </Box>
    </Box>
  );
};
