import {
  AppBar,
  Toolbar,
  Typography,
  IconButton,
  Drawer,
  List,
  ListItem,
  ListItemText,
  Box,
} from '@mui/material';
import MenuIcon from '@mui/icons-material/Menu';
import { useState } from 'react';
import { useNavigate, Outlet } from 'react-router-dom';

export default function Layout() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const navigate = useNavigate();

  const handleNavigate = (path: string) => {
    navigate(path);
    setDrawerOpen(false);
  };

  return (
    <>
      <AppBar
        position="static"
        elevation={4}  // Slight shadow for depth
        sx={{
          backgroundColor: 'rgba(255, 255, 255, 0.9)', // semi-transparent white background
          backdropFilter: 'blur(10px)', // blur effect for depth
          color: 'inherit',
          borderBottom: '2px solid',
          borderColor: 'primary.main', // blue accent line
        }}
      >
        <Toolbar sx={{ justifyContent: 'space-between' }}>
          <IconButton
            edge="start"
            onClick={() => setDrawerOpen(true)}
            sx={{
              color: 'inherit',
              '&:hover': {
                backgroundColor: 'rgba(25, 118, 210, 0.1)', // subtle hover effect
              },
              fontSize: '1.5rem',  // larger icon
            }}
          >
            <MenuIcon />
          </IconButton>
          <Typography
            variant="h6"
            sx={{
              flexGrow: 1,
              textAlign: 'center',
              fontWeight: 'bold', // stronger font weight
              letterSpacing: 1.2,  // spacing between letters
              fontSize: '2rem', // slightly larger font size
            }}
          >
            MealFeel
          </Typography>
          <Box sx={{ width: 48 }} /> {/* Filler box to balance layout */}
        </Toolbar>
      </AppBar>

      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)}>
        <Box sx={{ width: 240 }} role="presentation">
          <List>
            <ListItem button onClick={() => handleNavigate('/')}>
              <ListItemText primary="Meal Tracker" />
            </ListItem>
            <ListItem button onClick={() => handleNavigate('/insights')}>
              <ListItemText primary="Insight Finder" />
            </ListItem>
          </List>
        </Box>
      </Drawer>

      {/* Page content renders here */}
      <Box sx={{ p: 2 }}>
        <Outlet />
      </Box>
    </>
  );
}
