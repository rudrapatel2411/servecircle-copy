import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { HiOutlineArrowLeft, HiOutlineCalendarDays, HiOutlineCheckCircle, HiOutlineClock, HiOutlineChevronRight, HiOutlineShieldCheck, HiOutlineFire } from 'react-icons/hi2';
import '../Dashboard.css';
import './CustomerPages.css';

const FoodKitchenHub = () => {
 const { t } = useTranslation();

 // Tiffin Meal Builder state
 const [dietType, setDietType] = useState('veg'); // 'veg', 'non-veg', 'keto'
 const [duration, setDuration] = useState('monthly'); // 'weekly', 'monthly'
 const [isPaused, setIsPaused] = useState(false);
 
 // Interactive Calendar State
 const [activeDays, setActiveDays] = useState({ mon: true, tue: true, wed: true, thu: true, fri: true, sat: false, sun: false });

 const toggleDay = (day) => {
 setActiveDays(prev => ({ ...prev, [day]: !prev[day] }));
 };

 const activeDaysList = Object.keys(activeDays).filter(d => activeDays[d]);
 const activeDaysCount = activeDaysList.length || 5;

 // Home Chef state
 const [cuisine, setCuisine] = useState('indian'); // 'indian', 'mughlai', 'continental'
 const [chefGuests, setChefGuests] = useState(4);
 const [chefCourses, setChefCourses] = useState('3-course'); // '3-course' or '5-course'
 
 // Custom Cake state
 const [cakeStyle, setCakeStyle] = useState('minimalist'); // 'minimalist', 'fruit', 'fondant'
 const [cakeWeight, setCakeWeight] = useState(1); // 0.5, 1, 1.5, 2, 3 kg
 const [cakeFlavor, setCakeFlavor] = useState('Belgian Chocolate');
 const [cakeMessage, setCakeMessage] = useState('Happy Birthday!');
 const [cakeImage, setCakeImage] = useState(null);

 const calculateTiffinPrice = () => {
 const base = dietType === 'veg' ? 120 : dietType === 'non-veg' ? 150 : 180;
 // Calculate total actual meals based on selected active days per week
 const days = duration === 'weekly' ? activeDaysCount : activeDaysCount * 4;
 const discount = duration === 'monthly' ? 0.9 : 1.0; // 10% off on monthly
 return Math.max(1, Math.round(base * days * discount));
 };

 const calculateChefPrice = () => {
 const cuisinePrices = { indian: 599, mughlai: 899, continental: 1299 };
 const base = cuisinePrices[cuisine] || 599;
 const extraGuests = Math.max(0, chefGuests - 4);
 const guestCharge = extraGuests * 99; // ₹99 per guest above 4
 const courseCharge = chefCourses === '5-course' ? 400 : 0;
 return base + guestCharge + courseCharge;
 };

 const calculateCakePrice = () => {
 const basePerKg = cakeStyle === 'minimalist' ? 899 : cakeStyle === 'fruit' ? 1099 : 1499;
 const flavorAddon = (cakeFlavor === 'Red Velvet' || cakeFlavor === 'Belgian Chocolate') ? 150 : 0;
 return Math.round((basePerKg * cakeWeight) + flavorAddon);
 };

 const handleImageUploadSim = (e) => {
 if (e.target.files && e.target.files[0]) {
 setCakeImage(URL.createObjectURL(e.target.files[0]));
 }
 };

 return (
 <div className="page-content" style={{ minHeight: '92vh' }}>
 
 {/* Back Button */}
 <Link to="/customer/general-services" className="sidebar-link" style={{
 display: 'inline-flex', alignItems: 'center', gap: '8px',
 color: 'var(--navy-600)', fontWeight: 700, fontSize: '0.85rem',
 textDecoration: 'none', marginBottom: '20px', width: 'fit-content'
 }}>
 <HiOutlineArrowLeft /> Back to General Services
 </Link>



 <div style={{
 display: 'grid',
 gridTemplateColumns: 'repeat(auto-fit, minmax(min(300px, 100%), 1fr))',
 gap: '24px',
 marginBottom: '40px'
 }}>
 
 {/* Tiffin Meal Plan Builder */}
 <div className="gl gl-static" style={{
 borderRadius: '26px',
 padding: '26px',
 display: 'flex',
 flexDirection: 'column',
 justifyContent: 'space-between'
 }}>
 <div>
 <h3 style={{ fontSize: '1.2rem', color: 'var(--navy-800)', fontWeight: 800, marginBottom: '14px', display: 'flex', alignItems: 'center', gap: '8px' }}>
 {t('foodKitchen.tiffinTitle')}
 </h3>
 <p style={{ fontSize: '0.78rem', color: 'var(--gray-500)', marginBottom: '16px' }}>
 {t('foodKitchen.tiffinDesc')}
 </p>

 {/* Macro Tags */}
 <div style={{ display: 'flex', gap: '8px', marginBottom: '16px', flexWrap: 'wrap' }}>
 <span style={{ fontSize: '0.65rem', background: '#fff7ed', color: '#c2410c', padding: '4px 8px', borderRadius: '4px', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '4px' }}><HiOutlineFire /> High Protein (35g)</span>
 <span style={{ fontSize: '0.65rem', background: '#f0f5fa', color: '#065f46', padding: '4px 8px', borderRadius: '4px', fontWeight: 800 }}>{t('foodKitchenExt.lowCalorie')}</span>
 </div>

 {/* Diet type */}
 <div style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
 {['veg', 'non-veg', 'keto'].map((dt) => (
 <button
 key={dt}
 onClick={() => setDietType(dt)}
 style={{
 flex: 1,
 padding: '8px',
 borderRadius: '8px',
 border: '1.5px solid',
 borderColor: dietType === dt ? '#ea580c' : 'var(--gray-200)',
 background: dietType === dt ? 'rgba(234, 88, 12, 0.05)' : 'white',
 color: dietType === dt ? '#ea580c' : 'var(--gray-700)',
 fontWeight: 700,
 textTransform: 'uppercase',
 fontSize: '0.72rem',
 cursor: 'pointer'
 }}
 >
 {dt === 'veg' ? t('foodKitchen.veg') : dt === 'non-veg' ? t('foodKitchen.nonVeg') : t('foodKitchen.keto')}
 </button>
 ))}
 </div>

 {/* Duration */}
 <div style={{ display: 'flex', gap: '8px', marginBottom: '20px' }}>
 {['weekly', 'monthly'].map((dur) => (
 <button
 key={dur}
 onClick={() => setDuration(dur)}
 style={{
 flex: 1,
 padding: '8px',
 borderRadius: '8px',
 border: '1px solid',
 borderColor: duration === dur ? '#ea580c' : 'var(--gray-200)',
 background: duration === dur ? 'rgba(234, 88, 12, 0.05)' : 'white',
 color: duration === dur ? '#ea580c' : 'var(--gray-700)',
 fontWeight: 650,
 fontSize: '0.78rem',
 cursor: 'pointer'
 }}
 >
 {dur === 'weekly' ? t('foodKitchen.weeklyTiffin') : t('foodKitchen.monthlyTiffin')}
 </button>
 ))}
 </div>

 {/* Interactive Calendar */}
 <div style={{ marginBottom: '20px' }}>
 <label style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--navy-800)', display: 'block', marginBottom: '8px' }}>{t('foodKitchenExt.deliverySchedule')}</label>
 <div style={{ display: 'flex', gap: '6px' }}>
 {Object.keys(activeDays).map(day => (
 <div
 key={day}
 onClick={() => toggleDay(day)}
 className={`chip gl sm ${activeDays[day] ? 'active' : ''}`}
 style={{
 flex: 1,
 justifyContent: 'center',
 padding: '8px 0',
 fontSize: '0.72rem',
 fontWeight: 700,
 cursor: 'pointer',
 textTransform: 'uppercase',
 }}
 >
 {day.substring(0, 1)}
 </div>
 ))}
 </div>
 </div>

 {/* Subscription Switch */}
 <div className="sk" style={{
 borderRadius: '14px',
 padding: '12px 16px',
 display: 'flex',
 justifyContent: 'space-between',
 alignItems: 'center',
 fontSize: '0.8rem',
 marginBottom: '20px',
 }}>
 <div>
 <strong style={{ color: 'var(--ink)' }}>{t('foodKitchen.pauseSub')}</strong>
 <span style={{ display: 'block', fontSize: '0.68rem', color: 'var(--sub)' }}>{t('foodKitchen.pauseSubDesc')}</span>
 </div>
 <input
 type="checkbox"
 checked={isPaused}
 onChange={() => setIsPaused(!isPaused)}
 style={{ width: '18px', height: '18px', accentColor: 'var(--blue)', cursor: 'pointer' }}
 />
 </div>
 </div>

 <div className="sk" style={{
 borderRadius: '16px',
 padding: '16px',
 display: 'flex',
 justifyContent: 'space-between',
 alignItems: 'center',
 gap: '12px',
 flexWrap: 'wrap',
 }}>
 <div>
 <span style={{ fontSize: '0.72rem', color: 'var(--sub)', display: 'block' }}>{t('foodKitchen.subTotal')}</span>
 <span style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--ink)' }}>
 ₹{calculateTiffinPrice().toLocaleString()}
 </span>
 </div>
 <Link
 to={`/customer/book?service=${encodeURIComponent('Daily Tiffin Meal Plan Subscription')}&serviceId=tiffin-subscription&category=food-kitchen&price=${calculateTiffinPrice()}&dietType=${dietType}&duration=${duration}&activeDaysCount=${activeDaysCount}&deliveryDays=${encodeURIComponent(activeDaysList.join(','))}`}
 className="pb sz-s"
 style={{ textDecoration: 'none' }}
 >
 {t('foodKitchen.subscribePlan')}
 </Link>
 </div>
 </div>

 {/* Gourmet Home Chef Booking */}
 <div className="gl gl-static" style={{
 borderRadius: '26px',
 padding: '28px',
 display: 'flex',
 flexDirection: 'column',
 justifyContent: 'space-between'
 }}>
 <div>
 <h3 style={{ fontSize: '1.2rem', color: 'var(--ink)', fontWeight: 700, marginBottom: '14px', display: 'flex', alignItems: 'center', gap: '8px' }}>
 {t('foodKitchen.chefTitle')}
 </h3>
 <p style={{ fontSize: '0.78rem', color: 'var(--sub)', marginBottom: '12px' }}>
 {t('foodKitchen.chefDesc')}
 </p>

 {/* FSSAI & Hygiene Badge */}
 <div style={{ display: 'flex', gap: '8px', marginBottom: '20px', flexWrap: 'wrap' }}>
 <span className="pl pill s-ok" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
 <HiOutlineShieldCheck size={14}/> 100% FSSAI Certified
 </span>
 <span className="pl pill s-in">
 ⭐ 4.9 Hygiene Rating
 </span>
 </div>

 {/* Guest Count Counter */}
 <div className="sk" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', padding: '10px 14px', borderRadius: '14px' }}>
 <div>
 <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--ink)', display: 'block' }}>Expected Guests</span>
 <span style={{ fontSize: '0.68rem', color: 'var(--sub)' }}>Base 4 guests • ₹99/extra guest</span>
 </div>
 <div className="qty sk">
 <button type="button" onClick={() => setChefGuests(prev => Math.max(2, prev - 1))}>−</button>
 <span>{chefGuests}</span>
 <button type="button" onClick={() => setChefGuests(prev => Math.min(30, prev + 1))}>+</button>
 </div>
 </div>

 {/* Course Selector */}
 <div style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
 {['3-course', '5-course'].map(course => (
 <button
 key={course}
 type="button"
 onClick={() => setChefCourses(course)}
 style={{
 flex: 1,
 padding: '8px',
 borderRadius: '8px',
 border: '1.5px solid',
 borderColor: chefCourses === course ? '#ea580c' : 'var(--gray-200)',
 background: chefCourses === course ? 'rgba(234, 88, 12, 0.05)' : 'white',
 color: chefCourses === course ? '#ea580c' : 'var(--gray-700)',
 fontWeight: 700,
 fontSize: '0.78rem',
 cursor: 'pointer'
 }}
 >
 {course === '3-course' ? '3-Course Meal' : '5-Course Plating (+₹400)'}
 </button>
 ))}
 </div>

 {/* Cuisine choice */}
 <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '20px' }}>
 {[
 { id: 'indian', name: t('foodKitchen.indianName', 'Traditional Indian Feast '), desc: t('foodKitchen.indianDesc', 'Home-style authentic regional cuisines') },
 { id: 'mughlai', name: t('foodKitchen.mughlaiName', 'Royal Mughlai Banquet '), desc: t('foodKitchen.mughlaiDesc', 'Aromatic gravies, rich biryanis, and kebabs') },
 { id: 'continental', name: t('foodKitchen.continentalName', 'Premium European Course '), desc: t('foodKitchen.continentalDesc', 'Fine dining steaks, baked bakes, and rich pastas') }
 ].map((c) => (
 <div
 key={c.id}
 onClick={() => setCuisine(c.id)}
 style={{
 padding: '12px 16px',
 borderRadius: '10px',
 border: '1.5px solid',
 borderColor: cuisine === c.id ? '#ea580c' : 'var(--gray-200)',
 background: cuisine === c.id ? 'rgba(234, 88, 12, 0.03)' : 'white',
 cursor: 'pointer',
 display: 'flex',
 justifyContent: 'space-between',
 alignItems: 'center'
 }}
 >
 <div>
 <span style={{ fontSize: '0.85rem', fontWeight: 800, color: 'var(--navy-800)' }}>{c.name}</span>
 <span style={{ display: 'block', fontSize: '0.68rem', color: 'var(--gray-500)', marginTop: '2px' }}>{c.desc}</span>
 </div>
 <HiOutlineChevronRight style={{ color: cuisine === c.id ? '#ea580c' : 'var(--gray-400)' }} />
 </div>
 ))}
 </div>
 </div>

 <div style={{
 background: 'rgba(234, 88, 12, 0.03)',
 border: '1px solid rgba(234, 88, 12, 0.1)',
 borderRadius: '12px',
 padding: '16px',
 display: 'flex',
 justifyContent: 'space-between',
 alignItems: 'center'
 }}>
 <div>
 <span style={{ fontSize: '0.72rem', color: 'var(--gray-400)', display: 'block' }}>{t('foodKitchen.chefFee')}</span>
 <span style={{ fontSize: '1.25rem', fontWeight: 900, color: 'var(--navy-800)' }}>
 ₹{calculateChefPrice().toLocaleString()}
 </span>
 </div>
 <Link
 to={`/customer/book?service=${encodeURIComponent('Gourmet Home Chef (Per Meal)')}&serviceId=home-chef&category=food-kitchen&price=${calculateChefPrice()}&cuisine=${cuisine}&guests=${chefGuests}&courses=${chefCourses}`}
 className="btn-primary"
 style={{ padding: '8px 16px', background: '#ea580c', borderColor: '#ea580c' }}
 >
 {t('foodKitchen.bookChefSlot')}
 </Link>
 </div>
 </div>

 {/* Custom Cake Designer Scheduler */}
 <div className="gl gl-static" style={{
 borderRadius: '26px',
 padding: '28px',
 display: 'flex',
 flexDirection: 'column',
 justifyContent: 'space-between'
 }}>
 <div>
 <h3 style={{ fontSize: '1.2rem', color: 'var(--ink)', fontWeight: 700, marginBottom: '14px', display: 'flex', alignItems: 'center', gap: '8px' }}>
 {t('foodKitchen.cakeTitle')}
 </h3>
 <p style={{ fontSize: '0.78rem', color: 'var(--sub)', marginBottom: '16px' }}>
 {t('foodKitchen.cakeDesc')}
 </p>

 {/* Cake Style Selection */}
 <div style={{ marginBottom: '14px' }}>
 <label className="lb">{t('foodKitchen.decoratorStyle')}</label>
 <div className="fw sk">
 <select
 className="fld"
 value={cakeStyle}
 onChange={(e) => setCakeStyle(e.target.value)}
 >
 <option value="minimalist">{t('foodKitchen.minimalistCake')}</option>
 <option value="fruit">{t('foodKitchen.fruitCake')}</option>
 <option value="fondant">{t('foodKitchen.fondantCake')}</option>
 </select>
 </div>
 </div>

 {/* Cake Weight Selector */}
 <div style={{ marginBottom: '14px' }}>
 <label className="lb">Cake Weight (Kg)</label>
 <div style={{ display: 'flex', gap: '6px' }}>
 {[0.5, 1, 1.5, 2, 3].map(w => (
 <button
 key={w}
 type="button"
 onClick={() => setCakeWeight(w)}
 className={`chip gl sm ${cakeWeight === w ? 'active' : ''}`}
 style={{ flex: 1, justifyContent: 'center' }}
 >
 {w} Kg
 </button>
 ))}
 </div>
 </div>

 {/* Flavor & Inscription Message */}
 <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '14px' }}>
 <div>
 <label className="lb">Flavor</label>
 <div className="fw sk">
 <select
 className="fld"
 value={cakeFlavor}
 onChange={(e) => setCakeFlavor(e.target.value)}
 >
 <option value="Belgian Chocolate">Belgian Chocolate (+₹150)</option>
 <option value="Red Velvet">Red Velvet (+₹150)</option>
 <option value="Fresh Fruit">Fresh Fruit</option>
 <option value="Vanilla Buttercream">Vanilla Buttercream</option>
 <option value="Black Forest">Black Forest</option>
 </select>
 </div>
 </div>
 <div>
 <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--navy-800)', display: 'block', marginBottom: '4px' }}>Message on Cake</label>
 <input
 type="text"
 placeholder="e.g. Happy Birthday!"
 value={cakeMessage}
 onChange={(e) => setCakeMessage(e.target.value)}
 style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid var(--gray-300)', fontSize: '0.8rem' }}
 />
 </div>
 </div>

 {/* Photo Reference Upload simulator */}
 <div style={{ marginBottom: '20px' }}>
 <label style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--navy-800)', display: 'block', marginBottom: '6px' }}>{t('foodKitchen.refPhoto')}</label>
 <div style={{
 border: '1.5px dashed var(--gray-300)',
 borderRadius: '8px',
 padding: '12px',
 textAlign: 'center',
 background: 'var(--gray-50)',
 position: 'relative',
 cursor: 'pointer'
 }}>
 {cakeImage ? (
 <img src={cakeImage} alt="Uploaded Cake reference" style={{ maxHeight: '70px', margin: '0 auto', borderRadius: '6px' }} />
 ) : (
 <div>
 <span style={{ fontSize: '1.4rem', display: 'block' }}></span>
 <span style={{ fontSize: '0.72rem', color: 'var(--gray-400)' }}>{t('foodKitchen.tapToUpload')}</span>
 </div>
 )}
 <input
 type="file"
 accept="image/*"
 onChange={handleImageUploadSim}
 style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer' }}
 />
 </div>
 </div>
 </div>

 <div style={{
 background: 'rgba(234, 88, 12, 0.03)',
 border: '1px solid rgba(234, 88, 12, 0.1)',
 borderRadius: '12px',
 padding: '16px',
 display: 'flex',
 justifyContent: 'space-between',
 alignItems: 'center'
 }}>
 <div>
 <span style={{ fontSize: '0.72rem', color: 'var(--gray-400)', display: 'block' }}>{t('foodKitchen.consultationBooking')}</span>
 <span style={{ fontSize: '1.25rem', fontWeight: 900, color: 'var(--navy-800)' }}>
 ₹{calculateCakePrice().toLocaleString()}
 </span>
 </div>
 <Link
 to={`/customer/book?service=${encodeURIComponent('Celebration Custom Cake Designer')}&serviceId=custom-cake&category=food-kitchen&price=${calculateCakePrice()}&cakeStyle=${cakeStyle}&cakeWeight=${cakeWeight}&cakeFlavor=${encodeURIComponent(cakeFlavor)}&cakeMessage=${encodeURIComponent(cakeMessage)}`}
 className="btn-primary"
 style={{ padding: '8px 16px', background: '#ea580c', borderColor: '#ea580c' }}
 >
 {t('foodKitchen.orderCake')}
 </Link>
 </div>
 </div>
 </div>

		<div style={{ marginTop: '40px', marginBottom: '40px' }}>
			<div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '20px' }}>
				<div>
					<h2 style={{ fontSize: '1.6rem', color: 'var(--navy-900)', fontWeight: 900, margin: 0, paddingLeft: '12px', borderLeft: '4px solid #ea580c' }}>
						Premium Culinary Experiences
					</h2>
					<p style={{ fontSize: '0.85rem', color: 'var(--gray-500)', margin: '4px 0 0 12px' }}>
						Curated private dining, live backyard barbecues, hands-on masterclasses, and certified kitchen hygiene.
					</p>
				</div>
				<span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#c2410c', background: '#ffedd5', padding: '6px 14px', borderRadius: '30px', border: '1px solid #fed7aa' }}>
					⭐ 5-Star Hotel Trained Chefs & Certified Hygiene
				</span>
			</div>
			<div style={{
				display: 'grid',
				gridTemplateColumns: 'repeat(auto-fit, minmax(min(300px, 100%), 1fr))',
				gap: '20px'
			}}>
				{/* BBQ & Grill Setup */}
				<div style={{
					background: 'white',
					border: '1px solid var(--gray-200)',
					borderRadius: '26px',
					padding: '28px',
					boxShadow: 'var(--sh-card)',
					display: 'flex',
					flexDirection: 'column',
					justifyContent: 'space-between',
					transition: 'transform 0.2s, box-shadow 0.2s'
				}}>
					<div>
						<div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
							<span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#c2410c', background: '#ffedd5', padding: '4px 10px', borderRadius: '20px', letterSpacing: '0.5px' }}>
								🔥 LIVE CHARCOAL GRILL
							</span>
							<span style={{ fontSize: '0.85rem', fontWeight: 800, color: '#16a34a' }}>
								From ₹3,499
							</span>
						</div>
						<h3 style={{ fontSize: '1.25rem', color: 'var(--navy-800)', fontWeight: 800, marginBottom: '8px' }}>
							Backyard BBQ Setup
						</h3>
						<p style={{ fontSize: '0.82rem', color: 'var(--gray-600)', marginBottom: '16px', lineHeight: 1.5 }}>
							We bring the portable grill, organic lump coal, skewers, and chef marinades. Enjoy a live sizzle experience in your lawn, terrace, or balcony.
						</p>
						<div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '22px' }}>
							<div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.78rem', color: 'var(--navy-700)' }}>
								<span style={{ color: '#ea580c' }}>✓</span> <span>Pure Veg (Jain options) & Non-Veg live grill stations</span>
							</div>
							<div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.78rem', color: 'var(--navy-700)' }}>
								<span style={{ color: '#ea580c' }}>✓</span> <span>Cast-iron grill, skewers & eco palm-leaf tableware included</span>
							</div>
							<div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.78rem', color: 'var(--navy-700)' }}>
								<span style={{ color: '#ea580c' }}>✓</span> <span>100% Zero-Mess post-party grill cleaning & ash disposal</span>
							</div>
						</div>
					</div>
					<Link
						to="/customer/food-flow?type=bbq"
						className="btn btn-primary"
						style={{ padding: '13px 18px', background: 'linear-gradient(135deg, #ea580c 0%, #c2410c 100%)', borderColor: '#ea580c', fontWeight: 800, textAlign: 'center', borderRadius: '14px', boxShadow: '0 4px 14px rgba(234, 88, 12, 0.25)' }}
					>
						Configure BBQ Menu →
					</Link>
				</div>

				{/* Baking Masterclass */}
				<div style={{
					background: 'white',
					border: '1px solid var(--gray-200)',
					borderRadius: '26px',
					padding: '28px',
					boxShadow: 'var(--sh-card)',
					display: 'flex',
					flexDirection: 'column',
					justifyContent: 'space-between',
					transition: 'transform 0.2s, box-shadow 0.2s'
				}}>
					<div>
						<div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
							<span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#be185d', background: '#fce7f3', padding: '4px 10px', borderRadius: '20px', letterSpacing: '0.5px' }}>
								🧁 5-STAR PASTRY CHEF
							</span>
							<span style={{ fontSize: '0.85rem', fontWeight: 800, color: '#16a34a' }}>
								From ₹2,499
							</span>
						</div>
						<h3 style={{ fontSize: '1.25rem', color: 'var(--navy-800)', fontWeight: 800, marginBottom: '8px' }}>
							In-Home Baking Class
						</h3>
						<p style={{ fontSize: '0.82rem', color: 'var(--gray-600)', marginBottom: '16px', lineHeight: 1.5 }}>
							Book an elite pastry chef for hands-on sourdough, French macaron, celebration layer cake, or kids cookie masterclasses right in your kitchen.
						</p>
						<div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '22px' }}>
							<div style={{ display: 'center', alignItems: 'center', gap: '8px', fontSize: '0.78rem', color: 'var(--navy-700)' }}>
								<span style={{ color: '#db2777' }}>✓</span> <span>Solo private coaching, couple date-nights & kids workshops</span>
							</div>
							<div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.78rem', color: 'var(--navy-700)' }}>
								<span style={{ color: '#db2777' }}>✓</span> <span>Chef brings Callebaut chocolate, French butter & all tools</span>
							</div>
							<div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.78rem', color: 'var(--navy-700)' }}>
								<span style={{ color: '#db2777' }}>✓</span> <span>Masterclass recipe handbook & signed certificate included</span>
							</div>
						</div>
					</div>
					<Link
						to="/customer/food-flow?type=baking"
						className="btn btn-primary"
						style={{ padding: '13px 18px', background: 'linear-gradient(135deg, #db2777 0%, #be185d 100%)', borderColor: '#db2777', fontWeight: 800, textAlign: 'center', borderRadius: '14px', boxShadow: '0 4px 14px rgba(219, 39, 119, 0.25)' }}
					>
						Book Masterclass →
					</Link>
				</div>

				{/* Kitchen Deep Clean & Pantry */}
				<div style={{
					background: 'white',
					border: '1px solid var(--gray-200)',
					borderRadius: '26px',
					padding: '28px',
					boxShadow: 'var(--sh-card)',
					display: 'flex',
					flexDirection: 'column',
					justifyContent: 'space-between',
					transition: 'transform 0.2s, box-shadow 0.2s'
				}}>
					<div>
						<div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
							<span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#0369a1', background: '#e0f2fe', padding: '4px 10px', borderRadius: '20px', letterSpacing: '0.5px' }}>
								✨ 140°C STEAM SANITIZE
							</span>
							<span style={{ fontSize: '0.85rem', fontWeight: 800, color: '#16a34a' }}>
								From ₹1,999
							</span>
						</div>
						<h3 style={{ fontSize: '1.25rem', color: 'var(--navy-800)', fontWeight: 800, marginBottom: '8px' }}>
							Kitchen & Pantry Clean
						</h3>
						<p style={{ fontSize: '0.82rem', color: 'var(--gray-600)', marginBottom: '16px', lineHeight: 1.5 }}>
							Heavy oil & grease dissolution with high-pressure steam, food-safe bio-enzymatic agents, chimney degreasing, and aesthetic pantry decanting.
						</p>
						<div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '22px' }}>
							<div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.78rem', color: 'var(--navy-700)' }}>
								<span style={{ color: '#0ea5e9' }}>✓</span> <span>100% Food-grade non-toxic chemicals (zero acid fumes)</span>
							</div>
							<div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.78rem', color: 'var(--navy-700)' }}>
								<span style={{ color: '#0ea5e9' }}>✓</span> <span>Appliance degreasing: Chimney, Refrigerator, Microwave</span>
							</div>
							<div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.78rem', color: 'var(--navy-700)' }}>
								<span style={{ color: '#0ea5e9' }}>✓</span> <span>Pantry makeover with minimalist jar labels & 48h re-clean guarantee</span>
							</div>
						</div>
					</div>
					<Link
						to="/customer/food-flow?type=kitchen-clean"
						className="btn btn-primary"
						style={{ padding: '13px 18px', background: 'linear-gradient(135deg, #0ea5e9 0%, #0369a1 100%)', borderColor: '#0ea5e9', fontWeight: 800, textAlign: 'center', borderRadius: '14px', boxShadow: '0 4px 14px rgba(14, 165, 233, 0.25)' }}
					>
						Customize Cleaning →
					</Link>
				</div>

			</div>
		</div>
 </div>
 );
};

export default FoodKitchenHub;
